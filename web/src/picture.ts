// The sums behind the chart, apart from the drawing so that they can be tested.
import type { Trade } from './game'

// The camera keeps the price in the middle: there is always the same room above
// it for those who buy and below it for those who sell.
export interface Eye { centre: number; reach: number }
const REACH = 13 // ticks seen on each side in calm times
const FARTHEST = 34

export function look(now: Eye | null, mid: number, seen: { low: number; high: number }): Eye {
  const centre = now ? now.centre + (mid - now.centre) * 0.16 : mid
  const goal = Math.max(REACH, Math.min(FARTHEST, Math.max(seen.high - centre, centre - seen.low) + 2))
  if (!now) return { centre, reach: goal }
  // Quick to open, slow to close.
  return { centre, reach: now.reach + (goal - now.reach) * (goal > now.reach ? 0.3 : 0.05) }
}

// A crowd keeps its look for a third of a second, or the picture would flicker.
export class Mood {
  now: 1 | -1 | 0 | null = null
  private until = 0
  see(at: number, way: 1 | -1 | 0 | null): void {
    if (way === this.now) { this.until = at + 30; return }
    if (way !== null || at >= this.until) { this.now = way; this.until = at + 30 }
  }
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

// Of the jumps of a minute, how many cost next to nothing.
export function dodged(mids: readonly number[], gains: readonly number[]): { won: number; all: number } {
  const jumps = new Jumps()
  const seen = new Set<Jump>()
  mids.forEach((mid, i) => { jumps.push(i, mid); if (jumps.latest) seen.add(jumps.latest) })
  // From one second before, so that a hasty exit counts too.
  const won = [...seen].filter((j) => jumpResult(gains, { ...j, start: Math.max(0, j.start - 20) }) > -10)
  return { won: won.length, all: seen.size }
}
