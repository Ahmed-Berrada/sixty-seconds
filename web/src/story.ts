import type { Mark } from './chart'
import { Replay, STEPS, Session, crowd, direction, type Crowd, type Move, type RawEngine, type State, type Trade } from './game'
import { POINT } from './point'

const WINDOW = 200 // the engine looks for the worst two seconds
const WIDE = 4

// What happened in the worst two seconds, in facts a sentence can be made of.
export interface Story {
  from: number
  until: number
  cost: number
  stock: number // lots held when it began
  stockCost: number
  move: number // ticks
  picked: { count: number; price: number; side: 1 | -1 } | null // trades on the wrong side of the move
  sign: (Crowd & { step: number }) | null // a one-way crowd just before
  wider: number | null // the same seconds with the prices moved away at the sign
  ahead: number // steps between the sign and the moment the price starts to go
  marks: { stock: Mark; picked: Mark | null; end: Mark }
}

export function tell(raw: RawEngine, seed: number, moves: readonly Move[], state: State): Story | null {
  const start = Math.floor(state.worst / POINT) * POINT
  const end = Math.min(STEPS - POINT, start + WINDOW)
  const replay = new Replay(new Session(raw, seed), moves)
  const path: State[] = []
  const trades: Trade[] = []
  while (replay.session.state().now < end) {
    replay.advance(POINT)
    trades.push(...replay.session.trades())
    path[replay.session.state().now / POINT] = replay.session.state()
  }
  replay.session.free()
  const at = (step: number) => path[Math.max(1, step / POINT)]
  const [a, b] = [at(start), at(end)]
  if (!a || !b || b.euros - a.euros > -10) return null
  const cost = b.euros - a.euros
  const move = b.mid - a.mid

  // The customer bought (+1) and the price rose, or sold (-1) and it fell.
  const wrong = trades.filter((t) => t.mine && t.step > start && t.step <= end && t.side === Math.sign(move))
  const first = wrong[0]
  const picked = first
    ? { count: wrong.length, price: wrong.reduce((sum, t) => sum + t.price, 0) / wrong.length, side: first.side }
    : null

  // Search before the first losing trade and before the price starts to move.
  let sign: Story['sign'] = null
  const limit = first ? first.step : end
  for (let step = Math.max(POINT, start - 280); step < limit && !sign; step += POINT) {
    const now = at(step)
    if (step > start && now && Math.abs(now.mid - a.mid) >= 4) break
    const c = crowd(trades, step)
    if (direction(c) === Math.sign(move)) sign = { ...c, step }
  }

  // The same two seconds, had the prices been widened at the sign.
  let wider: number | null = null
  const before = sign && at(sign.step)
  if (sign && before && before.width < WIDE) {
    const other = new Replay(new Session(raw, seed), moves.filter((m) => m.step <= before.now))
    other.advance(before.now)
    other.session.quotes(WIDE, before.skew)
    let opening = a.euros
    if (before.now < start) {
      other.advance(start - before.now)
      opening = other.session.state().euros
    }
    other.advance(end - other.session.state().now)
    const result = other.session.state().euros - opening
    other.session.free()
    if (result >= cost + 15) wider = result
  }
  // The loss begins when the price first leaves where it was.
  let falls = start
  while (falls < end && Math.abs((at(falls)?.mid ?? a.mid) - a.mid) < 4) falls += POINT
  return {
    from: Math.max(0, Math.min(start, sign?.step ?? start) - 120),
    until: Math.min(STEPS - POINT, end + 40),
    cost, move, picked, sign, wider,
    ahead: sign ? Math.max(0, falls - sign.step) : 0,
    stock: a.position,
    stockCost: a.position * move,
    marks: {
      stock: { step: start, price: a.mid, text: '1' },
      picked: first ? { step: Math.ceil(first.step / POINT) * POINT, price: first.price, text: '2' } : null,
      end: { step: end, price: b.mid, text: first ? '3' : '2' },
    },
  }
}
