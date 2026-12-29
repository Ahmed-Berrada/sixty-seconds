// The page's view of the C++ engine. Prices are in ticks (1 cent), amounts in
// half ticks times lots; one lot is 100 shares, so one tick on one lot is 1 €.
export interface RawEngine {
  HEAP32: Int32Array
  _rules_version(): number
  _session_new(seed: number, robot: number): number
  _session_free(s: number): void
  _session_press(s: number, button: number): void
  _session_step(s: number, steps: number): void
  _session_state(s: number): number
  _session_trades(s: number): number
}

export const STEPS = 6000
export const STEP_MS = 10
// The player's four buttons, in the engine's order. One of the first three is
// always on; `empty` acts at once and leaves it as it is.
export const BUTTONS = ['near', 'normal', 'far', 'empty'] as const
export type Button = (typeof BUTTONS)[number]
export type Distance = Exclude<Button, 'empty'>
export const DISTANCES = ['near', 'normal', 'far'] as const
export const LIMIT = 5
export const EXIT_COST = 10 // euros per lot, the engine's `exit_cost`
// In the engine's order.
export const ROBOTS = ['still', 'near', 'far', 'keeper', 'wary', 'slow', 'rival', 'master', 'masher', 'contrary'] as const
export const LEVELS = ['slow', 'rival', 'master'] as const // the opponents, one after the other
export type Level = (typeof LEVELS)[number]
export type RobotName = (typeof ROBOTS)[number]

export interface State {
  now: number
  mid: number // ticks, may end in .5
  bid: number
  ask: number
  position: number
  euros: number
  distance: Distance
  done: boolean
  fills: number
  spread: number
  adverse: number
  inventory: number
  exits: number
  worst: number
  fingerprint: string
}
export interface Trade { step: number; price: number; qty: number; side: 1 | -1; mine: boolean }
export interface Move { step: number; button: Button }

export class Session {
  readonly moves: Move[] = []
  private readonly ptr: number

  constructor(private readonly raw: RawEngine, readonly seed: number, robot?: RobotName) {
    this.ptr = raw._session_new(seed, robot ? ROBOTS.indexOf(robot) : -1)
  }

  press(button: Button): void {
    const s = this.state()
    if (s.done || s.distance === button || (button === 'empty' && s.position === 0)) return
    this.moves.push({ step: s.now, button })
    this.raw._session_press(this.ptr, BUTTONS.indexOf(button))
  }

  step(n: number): void { this.raw._session_step(this.ptr, n) }

  state(): State {
    const at = this.raw._session_state(this.ptr) >> 2
    const h = this.raw.HEAP32.subarray(at, at + 16)
    const v = (i: number) => h[i] ?? 0
    const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0')
    return {
      now: v(0), mid: v(1) / 2, bid: v(2), ask: v(3), position: v(4), euros: v(5) / 2, distance: DISTANCES[v(6)] ?? 'normal', exits: v(7) / 2,
      done: v(8) === 1, fills: v(9), spread: v(10) / 2, adverse: v(11) / 2, inventory: v(12) / 2, worst: v(13),
      fingerprint: hex(v(15)) + hex(v(14)),
    }
  }

  trades(): Trade[] {
    const at = this.raw._session_trades(this.ptr) >> 2
    const h = this.raw.HEAP32
    const out: Trade[] = []
    for (let i = 0; i < (h[at] ?? 0); i++) {
      const o = at + 1 + i * 5
      out.push({ step: h[o] ?? 0, price: h[o + 1] ?? 0, qty: h[o + 2] ?? 0, side: (h[o + 3] ?? 1) > 0 ? 1 : -1, mine: h[o + 4] === 1 })
    }
    return out
  }

  free(): void { this.raw._session_free(this.ptr) }
}

// Feeds a recorded game back into a session, up to `until`.
export class Replay {
  private next = 0
  constructor(readonly session: Session, private readonly moves: readonly Move[]) {}
  advance(steps: number): void {
    const until = Math.min(STEPS, this.session.state().now + steps)
    for (let now = this.session.state().now; now < until; ) {
      let move = this.moves[this.next]
      while (move && move.step <= now) {
        this.session.press(move.button)
        move = this.moves[++this.next]
      }
      const stop = move ? Math.min(until, move.step) : until
      this.session.step(stop - now)
      now = stop
    }
  }
}

export function robotScore(raw: RawEngine, seed: number, robot: RobotName): number {
  const s = new Session(raw, seed, robot)
  s.step(STEPS)
  const euros = s.state().euros
  s.free()
  return euros
}

export interface Crowd { buys: number; sells: number }

// How many moments of the last 0.4 s saw customers buy, and how many saw them sell.
export function crowd(trades: readonly Trade[], now: number, span = 40): Crowd {
  const steps = new Map<number, number>()
  for (const t of trades) if (t.step > now - span && t.step <= now) steps.set(t.step, t.side)
  const sides = [...steps.values()]
  const buys = sides.filter((x) => x > 0).length
  return { buys, sells: sides.length - buys }
}
// +1 or -1 when a crowd goes one way, 0 when it goes both ways, null when it is calm.
export function direction({ buys, sells }: Crowd): 1 | -1 | 0 | null {
  const all = buys + sells
  if (all < 14) return null
  if (Math.abs(buys - sells) < 0.6 * all) return 0
  return buys > sells ? 1 : -1
}
