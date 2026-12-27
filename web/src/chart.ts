import {
  ColorType, CrosshairMode, LineSeries, LineStyle, createChart,
  type IChartApi, type IPrimitivePaneView, type ISeriesApi, type UTCTimestamp,
} from 'lightweight-charts'
import type { Session, State, Trade } from './game'
import { POINT } from './point'

// The library thinks in whole seconds, so point number n is given to it as
// second n and the axis is hidden.
const ORIGIN = 8740
const HALF_VIEW = 30
const STRIP = 84 // px kept at the bottom for the customers

type Target = Parameters<NonNullable<ReturnType<IPrimitivePaneView['renderer']>>['draw']>[0]
interface Quote { bid: number; ask: number }
export interface ChartLabels { bid: string; ask: string; buyers: string; sellers: string; price: (ticks: number) => string }
export interface Mark { step: number; price: number; text: string }

export class MarketChart {
  you = true // draw the player's two prices
  private readonly chart: IChartApi
  private readonly line: ISeriesApi<'Line'>
  private quotes: Quote[] = []
  private fills: Trade[] = []
  private bought: number[] = []
  private sold: number[] = []
  private marks: Mark[] = []
  private last = -1
  private count = 0
  private centre = ORIGIN
  private half = HALF_VIEW
  private frozen = false
  private size = ''
  private readonly font: string
  private readonly colours: Record<'you' | 'ink' | 'soft' | 'rule' | 'buyers' | 'sellers' | 'paper', string>
  private repaint: () => void = () => undefined

  constructor(private readonly host: HTMLElement, private labels: ChartLabels) {
    const css = getComputedStyle(document.documentElement)
    const c = (name: string) => css.getPropertyValue(name).trim()
    this.font = c('--font')
    this.colours = { you: c('--you'), ink: c('--ink'), soft: c('--soft'), rule: c('--rule'), buyers: c('--good'), sellers: c('--bad'), paper: c('--paper') }
    this.chart = createChart(host, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: this.colours.paper }, textColor: this.colours.soft, attributionLogo: true, fontFamily: this.font },
      grid: { vertLines: { visible: false }, horzLines: { color: '#eef1f5' } },
      timeScale: { visible: false, fixLeftEdge: false, rightOffset: 0 },
      rightPriceScale: { borderVisible: false },
      crosshair: { mode: CrosshairMode.Hidden },
      handleScroll: false,
      handleScale: false,
    })
    this.line = this.chart.addSeries(LineSeries, {
      color: c('--price'), lineWidth: 3, priceLineStyle: LineStyle.Dotted, priceLineColor: c('--price'),
      priceFormat: { type: 'custom', minMove: 0.01, formatter: (p: number) => (p < this.centre - this.half - 1 ? '' : this.labels.price(p)) },
      autoscaleInfoProvider: () => ({ priceRange: { minValue: this.centre - this.half, maxValue: this.centre + this.half } }),
    })
    const view = (zOrder: 'normal' | 'top', draw: (t: Target) => void): IPrimitivePaneView => ({ zOrder: () => zOrder, renderer: () => ({ draw }) })
    const views = [view('normal', (t) => this.drawCustomers(t)), view('top', (t) => this.drawPlayer(t))]
    this.line.attachPrimitive({ paneViews: () => views, attached: ({ requestUpdate }) => { this.repaint = requestUpdate } })
  }

  setLabels(labels: ChartLabels): void { this.labels = labels; this.repaint() }

  clear(): void {
    this.quotes = []
    this.fills = []
    this.bought = []
    this.sold = []
    this.marks = []
    this.last = -1
    this.count = 0
    this.centre = ORIGIN
    this.half = HALF_VIEW
    this.frozen = false
    this.line.setData([])
  }

  // Call every POINT steps.
  push(session: Session, state: State): Trade[] {
    const at = state.now / POINT
    const trades = session.trades()
    this.quotes[at] = { bid: state.bid, ask: state.ask }
    const moments = (side: number) => new Set(trades.filter((t) => t.side === side && t.step > state.now - POINT).map((t) => t.step)).size
    this.bought[at] = moments(1)
    this.sold[at] = moments(-1)
    for (const t of trades) if (t.mine && t.step > state.now - POINT) this.fills.push(t)
    if (!this.frozen) this.centre = this.last < 0 ? state.mid : this.centre + (state.mid - this.centre) * 0.09
    this.line.update({ time: (1e9 + at) as UTCTimestamp, value: state.mid })
    this.last = at
    this.count++
    this.show()
    return trades
  }

  // Show everything pushed so far as one still picture, with numbered marks.
  still(low: number, high: number, marks: Mark[]): void {
    this.frozen = true
    this.centre = (low + high) / 2
    this.half = Math.max(16, (high - low) / 2 + 8)
    this.marks = marks
    this.show()
  }

  show(): void {
    if (this.last < 0) return
    const narrow = this.host.clientWidth < 600
    const size = `${this.host.clientHeight} ${narrow}`
    if (size !== this.size) {
      this.size = size
      this.chart.applyOptions({ rightPriceScale: { visible: !narrow, scaleMargins: { top: 0.02, bottom: Math.min(0.4, STRIP / Math.max(1, this.host.clientHeight)) } } })
    }
    const points = this.frozen ? this.count - 1 : narrow ? 130 : 300
    const end = this.count - 1
    this.chart.timeScale().setVisibleLogicalRange({ from: end - points, to: end + points * (narrow ? 0.46 : 0.18) })
  }

  private x(at: number): number {
    const scale = this.chart.timeScale()
    return scale.logicalToCoordinate((this.count - 1 - (this.last - at)) as never) ?? -1e4
  }
  private y(price: number): number { return this.line.priceToCoordinate(price) ?? -1e4 }

  // Above the axis the customers who buy, below it those who sell.
  private drawCustomers(target: Target): void {
    target.useMediaCoordinateSpace(({ context: g, mediaSize }) => {
      if (this.last < 0) return
      const axis = mediaSize.height - STRIP / 2
      g.fillStyle = this.colours.paper
      g.fillRect(0, mediaSize.height - STRIP, mediaSize.width, STRIP)
      const from = Math.max(0, this.last - 420)
      const w = this.x(1) - this.x(0)
      const recent = (list: number[], i: number) => (list[i] ?? 0) + (list[i - 1] ?? 0) + (list[i - 2] ?? 0) + (list[i - 3] ?? 0)
      for (let i = from; i <= this.last; i++) {
        const up = Math.min(15, recent(this.bought, i)) * 2.2
        const down = Math.min(15, recent(this.sold, i)) * 2.2
        g.fillStyle = this.colours.buyers
        g.fillRect(this.x(i) - w / 2, axis - up, Math.max(1, w * 0.8), up)
        g.fillStyle = this.colours.sellers
        g.fillRect(this.x(i) - w / 2, axis, Math.max(1, w * 0.8), down)
      }
      g.fillStyle = this.colours.soft
      g.fillRect(0, axis - 0.5, this.x(this.last), 1)
      g.fillStyle = this.colours.rule
      g.fillRect(0, mediaSize.height - STRIP, mediaSize.width, 1)
      g.font = `500 12px ${this.font}`
      g.textBaseline = 'middle'
      g.fillStyle = this.colours.buyers
      g.fillText(this.labels.buyers, this.x(this.last) + 8, axis - 13)
      g.fillStyle = this.colours.sellers
      g.fillText(this.labels.sellers, this.x(this.last) + 8, axis + 14)
    })
  }

  private drawPlayer(target: Target): void {
    target.useMediaCoordinateSpace(({ context: g, mediaSize }) => {
      if (this.last < 0) return
      if (this.you) this.drawQuotes(g, mediaSize)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = `600 13px ${this.font}`
      for (const m of this.marks) {
        const [x, y] = [this.x(m.step / POINT), this.y(m.price)]
        g.fillStyle = this.colours.paper
        g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill()
        g.fillStyle = this.colours.ink
        g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill()
        g.fillStyle = this.colours.paper
        g.fillText(m.text, x, y + 0.5)
      }
      g.textAlign = 'start'
    })
  }

  private drawQuotes(g: CanvasRenderingContext2D, area: { width: number; height: number }): void {
    const from = Math.max(0, this.last - 420)
    const trace = (pick: (q: Quote) => number, back = false) => {
      for (let k = 0; k <= this.last - from; k++) {
        const i = back ? this.last - k : from + k
        const q = this.quotes[i]
        if (!q || q.bid < 0) continue
        const [a, b] = back ? [this.x(i + 1), this.x(i)] : [this.x(i), this.x(i + 1)]
        g.lineTo(a, this.y(pick(q)))
        g.lineTo(b, this.y(pick(q)))
      }
    }
    g.beginPath(); trace((q) => q.ask); trace((q) => q.bid, true); g.closePath()
    g.fillStyle = this.colours.you; g.globalAlpha = 0.12; g.fill(); g.globalAlpha = 1
    g.strokeStyle = this.colours.you; g.lineWidth = 2
    for (const pick of [(q: Quote) => q.ask, (q: Quote) => q.bid]) { g.beginPath(); trace(pick); g.stroke() }

    for (const f of this.fills) {
      const at = Math.ceil(f.step / POINT)
      if (at < from) continue
      // The customer bought: the player sold, so the arrow points down.
      const [x, y, d] = [this.x(at), this.y(f.price), f.side > 0 ? -1 : 1]
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - 5.5, y + 10 * d); g.lineTo(x + 5.5, y + 10 * d); g.closePath()
      g.fillStyle = this.colours.you; g.fill()
      g.strokeStyle = this.colours.paper; g.lineWidth = 1; g.stroke()
    }

    const q = this.quotes[this.last]
    if (!q || q.bid < 0) return
    const x = this.x(this.last + 1)
    g.font = `600 13px ${this.font}`
    g.textBaseline = 'middle'
    const chip = (text: string, y: number) => {
      const wide = g.measureText(text).width + 14
      const left = Math.min(x + 6, area.width - wide)
      const cy = Math.max(12, Math.min(area.height - STRIP - 12, y))
      g.fillStyle = this.colours.you
      g.fillRect(left, cy - 11, wide, 22)
      g.fillStyle = this.colours.paper
      g.fillText(text, left + 7, cy + 0.5)
    }
    // Keep the two labels apart when the prices are close.
    const [ya, yb] = [this.y(q.ask), this.y(q.bid)]
    const gap = Math.max(0, 25 - (yb - ya)) / 2
    chip(this.labels.ask, ya - gap)
    chip(this.labels.bid, yb + gap)
  }
}
