// The page's view of the C++ engine. Prices are in ticks (1 cent), amounts in
// half ticks times lots; one lot is 100 shares, so one tick on one lot is 1 €.
export interface RawEngine {
  HEAP32: Int32Array
  _rules_version(): number
  _session_new(seed: number, robot: number): number
  _session_free(s: number): void
  _session_quotes(s: number, width: number, skew: number): void
  _session_step(s: number, steps: number): void
  _session_state(s: number): number
  _session_depth(s: number): number
  _session_trades(s: number): number
}

export const STEPS = 6000
export const STEP_MS = 10
export const WIDTHS = [1, 2, 3, 4, 6, 9, 13, 18, 24, 32] as const
export const START_WIDTH = 2
export const MAX_SKEW = 12
export const LIMIT = 10
export const DEPTH = 81
export const ROBOTS = ['still', 'distant', 'balanced', 'attentive'] as const
export type RobotName = (typeof ROBOTS)[number]

export interface State {
  now: number
  mid: number // ticks, may end in .5
  bid: number
  ask: number
  position: number
  euros: number
  width: number
  skew: number
  done: boolean
  fills: number
  spread: number
  adverse: number
  inventory: number
  worst: number
  fingerprint: string
}
export interface Trade { step: number; price: number; qty: number; side: 1 | -1; mine: boolean }
export interface Move { step: number; width: number; skew: number }

export class Session {
  readonly moves: Move[] = []
  private readonly ptr: number
  private width = START_WIDTH
  private skew = 0

  constructor(private readonly raw: RawEngine, readonly seed: number, robot?: RobotName) {
    this.ptr = raw._session_new(seed, robot ? ROBOTS.indexOf(robot) : -1)
  }

  quotes(width: number, skew: number): void {
    const w = Math.max(0, Math.min(WIDTHS.length - 1, Math.round(width)))
    const k = Math.max(-MAX_SKEW, Math.min(MAX_SKEW, Math.round(skew)))
    if (w === this.width && k === this.skew) return
    this.width = w
    this.skew = k
    this.moves.push({ step: this.state().now, width: w, skew: k })
    this.raw._session_quotes(this.ptr, w, k)
  }

  step(n: number): void { this.raw._session_step(this.ptr, n) }

  state(): State {
    const at = this.raw._session_state(this.ptr) >> 2
    const h = this.raw.HEAP32.subarray(at, at + 16)
    const v = (i: number) => h[i] ?? 0
    const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0')
    return {
      now: v(0), mid: v(1) / 2, bid: v(2), ask: v(3), position: v(4), euros: v(5) / 2, width: v(6), skew: v(7),
      done: v(8) === 1, fills: v(9), spread: v(10) / 2, adverse: v(11) / 2, inventory: v(12) / 2, worst: v(13),
      fingerprint: hex(v(15)) + hex(v(14)),
    }
  }

  // Copies: the engine reuses its buffers on the next call.
  depth(): { from: number; bids: Int32Array; asks: Int32Array } {
    const at = this.raw._session_depth(this.ptr) >> 2
    const h = this.raw.HEAP32
    return { from: h[at] ?? 0, bids: h.slice(at + 1, at + 1 + DEPTH), asks: h.slice(at + 1 + DEPTH, at + 1 + 2 * DEPTH) }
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
        this.session.quotes(move.width, move.skew)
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
