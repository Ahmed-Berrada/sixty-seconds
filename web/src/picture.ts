// The sums behind the chart, apart from the drawing so that they can be tested.
import type { Trade } from './game'

export interface Range { low: number; high: number }
const LEAST = 24 // ticks always visible: small moves must look small

// The visible range follows the market: quick to open, slow to close.
export function scaleTo(now: Range | null, seen: Range): Range {
  const spare = Math.max(3, (LEAST - (seen.high - seen.low)) / 2)
  const goal = { low: seen.low - spare, high: seen.high + spare }
  if (!now) return goal
  const ease = (from: number, to: number, opens: boolean) => from + (to - from) * (opens ? 0.35 : 0.03)
  return { low: ease(now.low, goal.low, goal.low < now.low), high: ease(now.high, goal.high, goal.high > now.high) }
}

// What a trade is worth once the market has moved on: the engine's margin and
// adverse selection together. One tick on one lot is one euro.
export function markout(trade: Trade, mid: number): number {
  return trade.side * trade.qty * (trade.price - mid)
}

export interface Group { step: number; side: 1 | -1; euros: number; low: number; high: number }

// One amount for neighbouring trades of the same side, or they would overlap.
// Groups are cut from the start of the minute, so an amount never jumps about.
export function groupResults(fills: readonly (Trade & { result: number | null })[], span: number): Group[] {
  const out: Group[] = []
  const open = new Map<number, Group & { from: number }>()
  for (const f of fills) {
    const g = open.get(f.side)
    if (g && f.step - g.from < span) {
      if (f.result === null) continue
      g.euros += f.result
      g.low = Math.min(g.low, f.price)
      g.high = Math.max(g.high, f.price)
      continue
    }
    if (f.result === null) continue
    const next = { from: f.step, step: f.step, side: f.side, euros: f.result, low: f.price, high: f.price }
    open.set(f.side, next)
    out.push(next)
  }
  return out
}

export interface Jump { start: number; end: number; from: number; to: number }

// What the player's total did during a jump and just after.
export function jumpResult(gains: readonly number[], jump: Jump): number {
  return (gains[Math.min(gains.length - 1, jump.end + 4)] ?? 0) - (gains[jump.start] ?? 0)
}

// Ten cents within 0.3 s is a jump. It is measured from where it began to
// where it stopped, not over a sliding window.
export class Jumps {
  latest: Jump | null = null
  private mids: number[] = []
  private moving = false

  push(at: number, mid: number): void {
    this.mids[at] = mid
    const before = this.mids[at - 6]
    if (before === undefined) return
    const fast = Math.abs(mid - before) >= 10
    const jump = this.latest
    if (fast && !this.moving) {
      this.latest = { start: at - 6, end: at, from: before, to: mid }
      this.moving = true
    } else if (jump && this.moving) {
      const up = jump.to > jump.from
      if (up ? mid > jump.to : mid < jump.to) { jump.to = mid; jump.end = at }
      if (!fast) this.moving = false
    }
  }
}
