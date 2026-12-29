import { crowd, direction, type Button, type State, type Trade } from './game'
import type { Text } from './i18n'
import { Jumps, type Jump } from './picture'
import { POINT } from './point'

export interface Card { text: string; press: Button | null; number: number; last: boolean }
export const LESSON_STEPS = 6
const [TRADE, STOCK, CROWD, AWAY, JUMP, BOTH] = [0, 1, 2, 3, 4, 5]

// A real minute of market that stops at each new idea. Nothing is scripted:
// every stage waits until the market shows what it wants to talk about.
export class Lesson {
  private stage = TRADE
  private since = 0
  private readonly jumps = new Jumps()
  private lean = 0 // when a crowd was last seen going one way
  private held = 0 // lots, when the crowd turned against them
  private calls = 0 // jumps since the crowd card
  private seen: Jump | null = null
  private trades: Trade[] = []
  private mids: number[] = []
  private state: State | null = null

  constructor(private readonly price: (ticks: number) => string) {}

  observe(s: State, trades: readonly Trade[]): void {
    this.state = s
    this.mids.push(s.mid)
    this.jumps.push(s.now / POINT, s.mid)
    if (this.jumps.latest !== this.seen) { this.seen = this.jumps.latest; this.calls++ }
    this.trades.push(...trades)
  }

  // Returns true when the market must stop and a card be shown.
  watch(s: State, trades: readonly Trade[]): boolean {
    this.observe(s, trades)
    const waited = s.now - this.since
    const way = direction(crowd(this.trades, s.now))
    if (way === 1 || way === -1) this.lean = s.now
    const ready = [
      () => s.now >= 100 && this.pair() !== null,
      () => waited >= 60 && s.position >= 3,
      () => way === -1 && s.position >= 2 && Math.abs(s.mid - (this.mids.at(-16) ?? s.mid)) < 6,
      () => waited >= 10,
      () => this.calls > 0 && this.calm() && s.now - this.lean > 40,
      () => waited >= 60 && way === 0,
    ][this.stage]
    if (!s.done && !ready?.()) return false
    if (s.done) this.stage = BOTH
    if (this.stage === CROWD) { this.calls = 0; this.held = s.position }
    return true
  }

  card(t: Text): Card {
    const s = this.state
    const pair = this.pair()
    const text = !s ? '' : [
      () => (!pair ? '' : t.lessonTrade(this.price(pair.buy), this.price(pair.sell), pair.sell - pair.buy)),
      () => t.lessonStock(s.position * 100),
      () => t.lessonCrowd,
      () => t.lessonAway,
      () => {
        if (!this.seen) return ''
        const cents = Math.round(Math.abs(this.seen.to - this.seen.from))
        return t.lessonJump(cents, this.held * 100, this.held * cents)
      },
      () => t.lessonBoth,
    ][this.stage]?.() ?? ''
    return { text, press: this.wanted, number: this.stage + 1, last: this.stage === BOTH }
  }

  // The stock is hidden until its own card: one idea at a time.
  get stockShown(): boolean { return this.stage >= STOCK }

  next(): void {
    this.stage++
    this.since = this.state?.now ?? 0
  }

  // The button each idea is learnt with: all four are pressed once.
  private get wanted(): Button | null {
    return this.stage === CROWD ? 'empty' : this.stage === AWAY ? 'far' : this.stage === JUMP ? 'normal' : this.stage === BOTH ? 'near' : null
  }
  // The jump is over, so the card gives its full size.
  private calm(): boolean { return Math.abs((this.mids.at(-1) ?? 0) - (this.mids.at(-5) ?? 0)) < 4 }
  // The latest purchase and the latest sale, when together they earned something.
  private pair(): { buy: number; sell: number } | null {
    const mine = this.trades.filter((t) => t.mine)
    const buy = mine.filter((t) => t.side < 0).at(-1)?.price
    const sell = mine.filter((t) => t.side > 0).at(-1)?.price
    return buy !== undefined && sell !== undefined && sell > buy ? { buy, sell } : null
  }
}
