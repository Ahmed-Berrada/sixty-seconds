import { START_WIDTH, crowd, direction, type State, type Trade } from './game'
import type { Text } from './i18n'

export type Key = 'tighter' | 'wider' | 'lower' | 'higher'
export interface Card { text: string; key: Key | null; number: number; last: boolean }
export const LESSON_STEPS = 11
const FAR = 3 // index of a clearly wider pair of prices

// A real minute of market that stops at each new idea. Nothing is scripted:
// every stage waits until the market shows what it wants to talk about.
export class Lesson {
  quotesShown = false
  private stage = 0
  private since = 0
  private mark = 0 // price when the crowd was noticed
  private key: Key | null = null
  private trades: Trade[] = []
  private mids: number[] = []
  private state: State | null = null

  constructor(private readonly price: (ticks: number) => string) {}

  observe(s: State, trades: readonly Trade[]): void {
    this.state = s
    this.mids.push(s.mid)
    this.trades.push(...trades)
  }

  // Returns true when the market must stop and a card be shown.
  watch(s: State, trades: readonly Trade[]): boolean {
    this.observe(s, trades)
    const waited = s.now - this.since
    const way = direction(crowd(this.trades, s.now))
    const mine = this.mine()
    const ready = [
      () => s.now >= 200,
      () => waited >= 60,
      () => waited >= 80 && mine.length > 0,
      () => waited >= 40 && this.pair() !== null,
      () => waited >= 40,
      () => waited >= 200,
      () => waited >= 60 && Math.abs(s.position) >= 3,
      () => Math.abs(s.position) <= 1,
      () => (way === 1 || way === -1) && Math.abs(s.mid - (this.mids.at(-16) ?? s.mid)) < 6,
      () => Math.abs(s.mid - this.mark) >= 12,
      () => waited >= 100 && this.rush(s.now),
      () => waited >= 170,
    ][this.stage]
    if (!s.done && !ready?.()) return false
    if (s.done) this.stage = LESSON_STEPS
    if (this.stage === 1) this.quotesShown = true
    if (this.stage === 8) this.mark = s.mid
    this.key = this.wanted(s)
    return true
  }

  card(t: Text): Card {
    const s = this.state
    const trade = this.mine().at(-1)
    const pair = this.pair()
    const text = !s ? '' : [
      () => t.lesson1,
      () => t.lesson2(this.price(s.bid), this.price(s.ask)),
      () => (!trade ? '' : trade.side < 0 ? t.lesson3Bought(this.price(trade.price)) : t.lesson3Sold(this.price(trade.price))),
      () => (!pair ? '' : t.lesson4(this.price(pair.buy), this.price(pair.sell), pair.sell - pair.buy)),
      () => t.lesson5,
      () => t.lesson6,
      () => (s.position > 0 ? t.lesson7Long(s.position * 100) : t.lesson7Short(-s.position * 100)),
      () => t.lessonBack,
      () => (this.crowdSide() > 0 ? t.lesson8Buyers : t.lesson8Sellers),
      () => t.lesson9(Math.round(Math.abs(s.mid - this.mark)), s.mid > this.mark),
      () => t.lesson10,
      () => t.lesson11,
    ][this.stage]?.() ?? ''
    return { text, key: this.key, number: Math.min(LESSON_STEPS, this.stage + 1), last: this.stage >= LESSON_STEPS }
  }

  allows(dw: number, ds: number): boolean {
    const move = { tighter: [-1, 0], wider: [1, 0], lower: [0, -1], higher: [0, 1] }[this.key ?? 'tighter']
    return this.key !== null && move[0] === dw && move[1] === ds
  }

  // After a press: has the player gone far enough?
  satisfied(width: number, skew: number): boolean {
    if (this.key === 'wider') return width >= FAR
    if (this.key === 'tighter') return width <= START_WIDTH
    if (this.stage === 7) return skew === 0
    return this.key === 'lower' ? skew <= -4 : skew >= 4
  }

  // The shop opens once the two prices have been introduced.
  get open(): boolean { return this.stage >= 2 }

  next(): void {
    this.stage++
    this.since = this.state?.now ?? 0
    this.key = null
  }

  private wanted(s: State): Key | null {
    if (this.stage === 4 || this.stage === 8) return s.width >= FAR ? null : 'wider'
    if (this.stage === 5 || this.stage === 10) return s.width <= START_WIDTH ? null : 'tighter'
    if (this.stage === 6) return s.position > 0 ? 'lower' : 'higher'
    if (this.stage === 7) return s.skew < 0 ? 'higher' : s.skew > 0 ? 'lower' : null
    return null
  }
  // Both sides busy for almost a second: long enough to be seen on the chart.
  private rush(now: number): boolean {
    const { buys, sells } = crowd(this.trades, now, 90)
    return buys + sells >= 45 && Math.abs(buys - sells) < 0.25 * (buys + sells)
  }
  private crowdSide(): number { const c = crowd(this.trades, this.state?.now ?? 0); return c.buys - c.sells }
  private mine(): Trade[] { return this.trades.filter((t) => t.mine) }
  // The latest purchase and the latest sale, when together they earned something.
  private pair(): { buy: number; sell: number } | null {
    const mine = this.mine()
    const buy = mine.filter((t) => t.side < 0).at(-1)?.price
    const sell = mine.filter((t) => t.side > 0).at(-1)?.price
    return buy !== undefined && sell !== undefined && sell > buy ? { buy, sell } : null
  }
}
