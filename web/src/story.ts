import { Replay, STEPS, Session, crowd, direction, type Crowd, type Move, type RawEngine, type State, type Trade } from './game'
import { Jumps } from './picture'
import { POINT } from './point'

const WINDOW = 200 // the engine looks for the worst two seconds

export interface Place { step: number; price: number }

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
  wider: number | null // the same seconds, had the player left at the sign
  leave: number // the stock to empty at that moment for the best result, 0 for none
  ahead: number // steps between the sign and the moment the price starts to go
  exit: { step: number; price: number; lots: number; paid: number; kept: number } | null // a stock emptied meanwhile, and what keeping it would have done
  worst: [number, number] // the two seconds, in steps
  marks: { stock: Place; picked: Place | null; end: Place }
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
  // The size the chart announced during the game, when these seconds hold a jump.
  const jumps = new Jumps()
  path.forEach((s, i) => { if (i >= start / POINT - 6) jumps.push(i, s.mid) })
  const move = jumps.latest ? jumps.latest.to - jumps.latest.from : b.mid - a.mid

  const last = jumps.latest ? Math.min(end, jumps.latest.end * POINT) : end
  // The customer bought (+1) and the price rose, or sold (-1) and it fell.
  const wrong = trades.filter((t) => t.mine && t.step > start && t.step <= last && t.side === Math.sign(move))
  const first = wrong[0]
  const picked = first
    ? { count: wrong.length, price: wrong.reduce((sum, t) => sum + t.price, 0) / wrong.length, side: first.side }
    : null

  // Search before the first losing trade and before the price starts to move.
  let sign: Story['sign'] = null
  const limit = first ? first.step : end
  // A crowd seen before the previous jump belongs to that jump.
  const past = new Jumps()
  let since = Math.max(POINT, start - 280)
  path.forEach((s, i) => { past.push(i, s.mid); if (past.latest && i * POINT < start - 30) since = Math.max(since, (past.latest.end + 6) * POINT) })
  for (let step = since; step < limit && !sign; step += POINT) {
    const now = at(step)
    if (step > start && now && Math.abs(now.mid - a.mid) >= 4) break
    const c = crowd(trades, step)
    if (direction(c) === Math.sign(move)) sign = { ...c, step }
  }

  // The same two seconds, had the player gone far at the sign, and perhaps emptied too.
  let wider: number | null = null
  let leave = 0
  const before = sign && at(sign.step)
  for (const empty of sign && before ? [false, true] : []) {
    if (!before || (empty ? before.position === 0 : before.distance === 'far')) continue
    const other = new Replay(new Session(raw, seed), moves.filter((m) => m.step < before.now))
    other.advance(before.now)
    other.session.press('far')
    if (empty) other.session.press('empty')
    other.advance(end - before.now)
    // Counted from the same amount as the real loss, so the price of leaving is in it.
    const result = other.session.state().euros - a.euros
    other.session.free()
    if (result >= Math.max(cost + 15, (wider ?? -Infinity) + 5)) { wider = result; leave = empty ? before.position : 0 }
  }
  let exit: Story['exit'] = null
  for (let step = start + POINT; step <= end && !exit; step += POINT) {
    const [was, now] = [at(step - POINT), at(step)]
    if (was && now && now.exits < was.exits) exit = { step, price: now.mid, lots: was.position, paid: was.exits - now.exits, kept: was.position * (b.mid - now.mid) }
  }
  // The loss begins when the price first leaves where it was.
  let falls = start
  while (falls < end && Math.abs((at(falls)?.mid ?? a.mid) - a.mid) < 4) falls += POINT
  return {
    from: Math.max(0, Math.min(start, sign?.step ?? start) - 120),
    until: Math.min(STEPS - POINT, end + 40),
    exit, worst: [start, end], cost, move, picked, sign, wider, leave,
    ahead: sign ? Math.max(0, falls - sign.step) : 0,
    stock: a.position,
    stockCost: a.position * move,
    marks: {
      stock: { step: start, price: a.mid },
      picked: first ? { step: Math.ceil(first.step / POINT) * POINT, price: first.price } : null,
      end: { step: end, price: b.mid },
    },
  }
}
