import { START_WIDTH, crowd, direction, type State, type Trade } from './game'
import type { Text } from './i18n'
import { Jumps, jumpResult, type Jump } from './picture'
import { POINT } from './point'

export type Key = 'tighter' | 'wider' | 'lower' | 'higher'
export interface Card { text: string; key: Key | null; number: number; last: boolean }
export const LESSON_STEPS = 5
const FAR = 3 // index of a clearly wider pair of prices
const [PRICES, , STOCK, CROWD, JUMP] = [0, 1, 2, 3, 4]

// A real minute of market that stops at each new idea. Nothing is scripted:
// every stage waits until the market shows what it wants to talk about.
export class Lesson {
  private stage = PRICES
  private since = 0
  private readonly jumps = new Jumps()
  private calls = 0 // jumps since the crowd card
  private key: Key | null = null
  private seen: Jump | null = null
  private trades: Trade[] = []
  private mids: number[] = []
  private gains: number[] = []
  private state: State | null = null

  constructor(private readonly price: (ticks: number) => string) {}

  observe(s: State, trades: readonly Trade[]): void {
    this.state = s
    this.mids.push(s.mid)
    this.jumps.push(s.now / POINT, s.mid)
    this.gains[s.now / POINT] = s.euros
    if (this.jumps.latest !== this.seen) { this.seen = this.jumps.latest; this.calls++ }
    this.trades.push(...trades)
  }

  // Returns true when the market must stop and a card be shown.
  watch(s: State, trades: readonly Trade[]): boolean {
    this.observe(s, trades)
    const waited = s.now - this.since
    const way = direction(crowd(this.trades, s.now))
    const ready = [
      () => s.now >= 150,
      () => waited >= 60 && this.pair() !== null,
      () => waited >= 60 && Math.abs(s.position) >= 3,
      () => s.skew === 0 && (way === 1 || way === -1) && Math.abs(s.mid - (this.mids.at(-16) ?? s.mid)) < 6,
      () => this.calls > 0 && this.calm(),
    ][this.stage]
    if (!s.done && !ready?.()) return false
    if (s.done) this.stage = JUMP
    if (this.stage === CROWD) this.calls = 0
    this.key = this.wanted(s)
    return true
  }

  card(t: Text): Card {
    const s = this.state
    const pair = this.pair()
    const text = !s ? '' : [
      () => t.lessonPrices(this.price(s.bid), this.price(s.ask)),
      () => (!pair ? '' : t.lessonTrade(this.price(pair.buy), this.price(pair.sell), pair.sell - pair.buy)),
      () => (s.position > 0 ? t.lessonLong(s.position * 100) : t.lessonShort(-s.position * 100)),
      () => (this.crowdSide() > 0 ? t.lessonBuyers : t.lessonSellers),
      () => {
        if (!this.seen) return ''
        const cents = Math.round(Math.abs(this.seen.to - this.seen.from))
        return t.lessonJump(cents, this.seen.to > this.seen.from, Math.round(jumpResult(this.gains, this.seen)), 5 * cents)
      },
    ][this.stage]?.() ?? ''
    return { text, key: this.key, number: this.stage + 1, last: this.stage === JUMP }
  }

  allows(key: Key): boolean { return this.key === key }

  // After a press: has the player gone far enough?
  satisfied(width: number, skew: number): boolean {
    if (this.key === 'wider') return width >= FAR
    if (this.key === 'tighter') return width <= START_WIDTH
    // The market moves with each press: the stock may already be gone.
    if (skew === 0) return true
    return this.key === 'lower' ? skew <= -4 : skew >= 4
  }

  // The shop opens once the two prices have been introduced.
  get open(): boolean { return this.stage > PRICES }
  // The stock is hidden until its own card: one idea at a time.
  get stockShown(): boolean { return this.stage >= STOCK }

  next(): void {
    this.stage++
    this.since = this.state?.now ?? 0
    this.key = null
  }

  private wanted(s: State): Key | null {
    if (this.stage === CROWD) return s.width >= FAR ? null : 'wider'
    if (this.stage === STOCK) return s.position > 0 ? 'lower' : 'higher'
    return null
  }
  // The jump is over, so the card gives its full size.
  private calm(): boolean { return Math.abs((this.mids.at(-1) ?? 0) - (this.mids.at(-5) ?? 0)) < 4 }
  private crowdSide(): number { const c = crowd(this.trades, this.state?.now ?? 0); return c.buys - c.sells }
  // The latest purchase and the latest sale, when together they earned something.
  private pair(): { buy: number; sell: number } | null {
    const mine = this.trades.filter((t) => t.mine)
    const buy = mine.filter((t) => t.side < 0).at(-1)?.price
    const sell = mine.filter((t) => t.side > 0).at(-1)?.price
    return buy !== undefined && sell !== undefined && sell > buy ? { buy, sell } : null
  }
}
