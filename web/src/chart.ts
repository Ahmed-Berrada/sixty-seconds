import { LIMIT, crowd, type Crowd, type Session, type State, type Trade } from './game'
import { Jumps, groupResults, jumpResult, markout, scaleTo, type Range } from './picture'
import { POINT } from './point'

// The live chart, drawn by hand on a 2D canvas. One point every 50 ms of play,
// a position in between on every frame, so the picture slides instead of jumping.
const SETTLE = 100 // steps after which the result of a trade is read
const FULL = 32 // customers in 0.4 s that fill the strip
const KEEP = 14 // half the height of a price label, plus a little air

interface Quote { bid: number | null; ask: number | null }
interface Fill extends Trade { result: number | null }
export interface ChartLabels {
  buy: string
  sell: string
  market: string
  full: string
  crowdBuy: (n: number) => string
  crowdSell: (n: number) => string
  jump: (cents: number, euros: number | null) => string
  price: (ticks: number) => string
  euros: (value: number) => string
}
export interface Mark { step: number; price: number; text: string }

export class MarketChart {
  you = true // draw the player's two prices
  private readonly g: CanvasRenderingContext2D
  private readonly canvas: HTMLCanvasElement
  private mids: number[] = []
  private gains: number[] = []
  private quotes: Quote[] = []
  private crowds: Crowd[] = []
  private recent: Trade[] = []
  private fills: Fill[] = []
  private jumps = new Jumps()
  private marks: Mark[] = []
  private first = -1
  private last = -1
  private ahead = 0
  private range: Range | null = null
  private frozen = false
  private width = 0
  private height = 0
  private readonly font: string
  private readonly colours: Record<'you' | 'ink' | 'soft' | 'rule' | 'grid' | 'price' | 'good' | 'bad' | 'paper' | 'buyers' | 'sellers', string>

  constructor(private readonly host: HTMLElement, private labels: ChartLabels) {
    const css = getComputedStyle(document.documentElement)
    const c = (name: string) => css.getPropertyValue(name).trim()
    this.font = c('--font')
    this.colours = {
      you: c('--you'), ink: c('--ink'), soft: c('--soft'), rule: c('--rule'), grid: c('--grid'), price: c('--price'),
      good: c('--good'), bad: c('--bad'), paper: c('--paper'), buyers: c('--buyers'), sellers: c('--sellers'),
    }
    this.canvas = document.createElement('canvas')
    this.canvas.setAttribute('aria-hidden', 'true')
    const g = this.canvas.getContext('2d', { alpha: false })
    if (!g) throw new Error('no 2D canvas')
    this.g = g
    host.append(this.canvas)
    new ResizeObserver(() => { this.fit(); this.draw() }).observe(host)
    this.fit()
  }

  setLabels(labels: ChartLabels): void { this.labels = labels; this.draw() }

  clear(): void {
    this.mids = []
    this.gains = []
    this.quotes = []
    this.crowds = []
    this.recent = []
    this.fills = []
    this.jumps = new Jumps()
    this.marks = []
    this.first = -1
    this.last = -1
    this.ahead = 0
    this.range = null
    this.frozen = false
  }

  // Call every POINT steps.
  push(session: Session, state: State): Trade[] {
    const at = state.now / POINT
    const trades = session.trades()
    if (this.first < 0) this.first = at
    this.last = at
    this.mids[at] = state.mid
    this.gains[at] = state.euros
    // At the limit the engine has withdrawn that order: do not draw it.
    this.quotes[at] = { bid: state.bid >= 0 && state.position < LIMIT ? state.bid : null, ask: state.ask >= 0 && state.position > -LIMIT ? state.ask : null }
    this.recent = [...this.recent, ...trades].filter((t) => t.step > state.now - 40)
    this.crowds[at] = crowd(this.recent, state.now)
    for (const t of trades) if (t.mine) this.fills.push({ ...t, result: null })
    for (const f of this.fills) if (f.result === null && state.now >= f.step + SETTLE) f.result = markout(f, state.mid)
    this.jumps.push(at, state.mid)
    if (!this.frozen) this.range = scaleTo(this.range, this.wanted())
    return trades
  }

  // Draws the present. `ahead` is how far the clock is into the next point, 0 to 1.
  show(ahead = 0): void {
    this.ahead = ahead
    this.draw()
  }

  // Show everything pushed so far as one still picture, with numbered marks.
  still(low: number, high: number, marks: Mark[]): void {
    this.frozen = true
    this.range = { low: low - 8, high: high + 8 }
    this.marks = marks
    this.draw()
  }

  private get narrow(): boolean { return this.width < 600 }
  private get strip(): number { return this.narrow ? 76 : 92 }
  private get gutter(): number { return this.narrow ? 112 : 156 }
  private get points(): number { return this.frozen ? Math.max(1, this.last - this.first) : this.narrow ? 110 : 230 }

  private fit(): void {
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    this.width = this.host.clientWidth
    this.height = this.host.clientHeight
    this.canvas.width = Math.round(this.width * ratio)
    this.canvas.height = Math.round(this.height * ratio)
    this.g.setTransform(ratio, 0, 0, ratio, 0, 0)
  }

  private wanted(): Range {
    let [low, high] = [Infinity, -Infinity]
    for (let i = Math.max(this.first, this.last - this.points); i <= this.last; i++) {
      const q = this.you ? this.quotes[i] : undefined
      for (const v of [this.mids[i], q?.bid, q?.ask]) if (v != null) { low = Math.min(low, v); high = Math.max(high, v) }
    }
    return { low, high }
  }

  private x(at: number): number {
    const head = this.width - this.gutter
    return head - (this.last + this.ahead - at) * (head / this.points)
  }
  private y(price: number): number {
    const { low, high } = this.range ?? { low: 0, high: 1 }
    const [top, bottom] = [20, this.height - this.strip - 20]
    return bottom - ((price - low) / (high - low)) * (bottom - top)
  }

  private draw(): void {
    const { g, width, height, colours } = this
    g.fillStyle = colours.paper
    g.fillRect(0, 0, width, height)
    if (this.last < 0 || !this.range || width === 0 || height < this.strip + 60) return
    g.lineJoin = 'round'
    g.textAlign = 'start'
    g.textBaseline = 'middle'
    g.save()
    g.beginPath()
    g.rect(0, 0, width, height - this.strip)
    g.clip()
    this.drawGrid()
    if (this.you) this.drawQuotes()
    this.drawPrice()
    if (!this.frozen) this.drawJump()
    if (this.you) this.drawFills()
    this.drawMarks()
    this.drawTags()
    g.restore()
    this.drawCrowd()
  }

  private get from(): number { return Math.max(this.first, this.last - this.points - 2) }

  private drawGrid(): void {
    const { g } = this
    const { low, high } = this.range ?? { low: 0, high: 0 }
    const every = high - low > 70 ? 20 : 10
    g.font = `400 11px ${this.font}`
    for (let p = Math.ceil(low / every) * every; p <= high; p += every) {
      const y = Math.round(this.y(p)) + 0.5
      g.fillStyle = this.colours.grid
      g.fillRect(0, y, this.width - this.gutter, 1)
      if (this.narrow) continue
      g.fillStyle = this.colours.soft
      g.fillText(this.labels.price(p), 12, y - 8)
    }
  }

  private drawPrice(): void {
    const { g } = this
    g.beginPath()
    for (let i = this.from; i <= this.last; i++) g.lineTo(this.x(i), this.y(this.mids[i] ?? 0))
    g.strokeStyle = this.colours.price
    g.lineWidth = 2.5
    g.stroke()
    g.beginPath()
    g.arc(this.x(this.last), this.y(this.mids[this.last] ?? 0), 4.5, 0, 7)
    g.fillStyle = this.colours.price
    g.fill()
  }

  private drawQuotes(): void {
    const { g } = this
    // The band between the two prices, one shape per stretch where both exist.
    g.fillStyle = this.colours.you
    g.globalAlpha = 0.09
    for (let i = this.from; i <= this.last; i++) {
      const start = i
      while (i <= this.last && this.quotes[i]?.bid != null && this.quotes[i]?.ask != null) i++
      if (i === start) continue
      g.beginPath()
      for (let k = start; k < i; k++) { const y = this.y(this.quotes[k]?.ask ?? 0); g.lineTo(this.x(k), y); g.lineTo(this.x(k + 1), y) }
      for (let k = i - 1; k >= start; k--) { const y = this.y(this.quotes[k]?.bid ?? 0); g.lineTo(this.x(k + 1), y); g.lineTo(this.x(k), y) }
      g.fill()
    }
    g.globalAlpha = 1
    g.strokeStyle = this.colours.you
    g.lineWidth = 2
    for (const side of ['ask', 'bid'] as const) {
      g.beginPath()
      let drawing = false
      for (let i = this.from; i <= this.last; i++) {
        const v = this.quotes[i]?.[side]
        if (v == null) { drawing = false; continue }
        const y = this.y(v)
        if (drawing) g.lineTo(this.x(i), y)
        else g.moveTo(this.x(i), y)
        g.lineTo(this.x(i + 1), y)
        drawing = true
      }
      g.stroke()
    }
  }

  private drawFills(): void {
    const { g } = this
    const seen = this.fills.filter((f) => f.step / POINT >= this.from)
    for (const f of seen) {
      // The customer bought: the player sold, so the arrow points down.
      const [x, y, d] = [this.x(f.step / POINT), this.y(f.price), f.side > 0 ? -1 : 1]
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x - 6, y + 10 * d)
      g.lineTo(x + 6, y + 10 * d)
      g.closePath()
      g.fillStyle = f.result === null ? this.colours.you : f.result < 0 ? this.colours.bad : this.colours.good
      g.fill()
      g.strokeStyle = this.colours.paper
      g.lineWidth = 1
      g.stroke()
    }
    if (this.frozen) return
    g.font = `600 13px ${this.font}`
    g.textAlign = 'center'
    for (const r of groupResults(this.fills, 46 / ((this.width - this.gutter) / this.points) * POINT)) {
      if (r.step / POINT < this.from || Math.round(r.euros) === 0) continue
      const x = this.x(r.step / POINT)
      // Beyond the farthest arrow of the group, so that no arrow is covered.
      const y = r.side > 0 ? this.y(r.high) - 20 : this.y(r.low) + 20
      this.halo(this.labels.euros(r.euros), Math.max(24, x), Math.max(9, Math.min(this.height - this.strip - 9, y)), r.euros < 0 ? this.colours.bad : this.colours.good)
    }
    g.textAlign = 'start'
  }

  private halo(text: string, x: number, y: number, colour: string): void {
    const { g } = this
    g.strokeStyle = this.colours.paper
    g.lineWidth = 4
    g.strokeText(text, x, y)
    g.fillStyle = colour
    g.fillText(text, x, y)
  }

  // A jump, with what it cost or gave the player.
  private drawJump(): void {
    const { g } = this
    const jump = this.jumps.latest
    if (!jump || this.last - jump.end > 50 || jump.end < this.from) return
    const move = Math.round(jump.to - jump.from)
    const euros = jumpResult(this.gains, jump)
    const text = this.labels.jump(move, this.you ? euros : null)
    g.font = `600 ${this.narrow ? 13 : 15}px ${this.font}`
    const wide = g.measureText(text).width + 16
    const x = Math.max(4, Math.min(this.x(jump.end) - wide / 2, this.width - this.gutter - wide - 4))
    const y = move < 0 ? 16 : this.height - this.strip - 16
    g.fillStyle = this.you && euros < -5 ? this.colours.bad : this.you && euros > 5 ? this.colours.good : this.colours.ink
    g.fillRect(x, y - 13, wide, 26)
    g.fillStyle = this.colours.paper
    g.fillText(text, x + 8, y + 0.5)
  }

  private drawMarks(): void {
    const { g } = this
    g.textAlign = 'center'
    g.font = `600 13px ${this.font}`
    for (const m of this.marks) {
      const [x, y] = [Math.max(14, this.x(m.step / POINT)), this.y(m.price)]
      g.fillStyle = this.colours.paper
      g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill()
      g.fillStyle = this.colours.ink
      g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill()
      g.fillStyle = this.colours.paper
      g.fillText(m.text, x, y + 0.5)
    }
    g.textAlign = 'start'
  }

  // The price and the player's two prices, in the margin on the right.
  private drawTags(): void {
    const { g } = this
    const x = this.width - this.gutter + 8
    const bottom = this.height - this.strip - KEEP
    const mid = this.mids[this.last] ?? 0
    const middle = Math.max(KEEP + 25, Math.min(bottom - 25, this.y(mid)))
    g.font = `600 13px ${this.font}`
    g.fillStyle = this.colours.price
    g.fillText(`${this.labels.market} ${this.labels.price(mid)}`, x + 7, middle)
    const q = this.quotes[this.last]
    if (!this.you || !q || (q.bid === null && q.ask === null)) return
    const chip = (name: string, value: number | null, y: number) => {
      const text = value === null ? this.labels.full : `${name} ${this.labels.price(value)}`
      g.fillStyle = value === null ? this.colours.rule : this.colours.you
      g.fillRect(x, y - 11, this.gutter - 12, 22)
      g.fillStyle = value === null ? this.colours.ink : this.colours.paper
      g.fillText(text, x + 7, y + 0.5)
    }
    chip(this.labels.sell, q.ask, Math.max(KEEP, Math.min(middle - 24, q.ask === null ? middle : this.y(q.ask))))
    chip(this.labels.buy, q.bid, Math.min(bottom, Math.max(middle + 24, q.bid === null ? middle : this.y(q.bid))))
  }

  // Above the axis the customers who buy, below it those who sell.
  private drawCrowd(): void {
    const { g } = this
    const top = this.height - this.strip
    const axis = top + this.strip / 2
    const unit = (this.strip / 2 - 4) / FULL
    g.fillStyle = this.colours.rule
    g.fillRect(0, top, this.width, 1)
    for (const side of ['buys', 'sells'] as const) {
      g.beginPath()
      g.moveTo(this.x(this.from), axis)
      for (let i = this.from; i <= this.last; i++) {
        const n = Math.min(FULL, this.crowds[i]?.[side] ?? 0) * unit
        g.lineTo(this.x(i), side === 'buys' ? axis - n : axis + n)
      }
      g.lineTo(this.x(this.last), axis)
      g.closePath()
      g.fillStyle = side === 'buys' ? this.colours.buyers : this.colours.sellers
      g.fill()
    }
    g.fillStyle = this.colours.ink
    g.fillRect(0, axis - 0.5, this.width - this.gutter, 1)
    const now = this.crowds[this.last] ?? { buys: 0, sells: 0 }
    const x = this.width - this.gutter + 8
    const say = (text: string, n: number, y: number, colour: string) => {
      g.font = `${n >= 10 ? 700 : 500} 13px ${this.font}`
      g.fillStyle = colour
      g.fillText(text, x, y)
    }
    say(this.labels.crowdBuy(now.buys), now.buys, axis - 13, this.colours.buyers)
    say(this.labels.crowdSell(now.sells), now.sells, axis + 14, this.colours.sellers)
  }
}
