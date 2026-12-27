import {
  ColorType, CrosshairMode, LineSeries, LineStyle, createChart,
  type IChartApi, type IPrimitivePaneView, type ISeriesApi, type UTCTimestamp,
} from 'lightweight-charts'
import type { Session, State, Trade } from './game'

// One chart point every 5 engine steps (50 ms). The library thinks in whole
// seconds, so point number n is given to it as second n and the axis is hidden.
export const POINT = 5
const ORIGIN = 8740
const RANGE = 700 // price levels kept in the depth picture
const POINTS = 1201
const LOW = ORIGIN - RANGE / 2
const HALF_VIEW = 30

type Target = Parameters<NonNullable<ReturnType<IPrimitivePaneView['renderer']>>['draw']>[0]
interface Quote { bid: number; ask: number }
export interface ChartLabels { bid: string; ask: string; price: (ticks: number) => string }

export class MarketChart {
  private readonly chart: IChartApi
  private readonly line: ISeriesApi<'Line'>
  private readonly picture = document.createElement('canvas')
  private readonly brush: CanvasRenderingContext2D
  private quotes: Quote[] = []
  private fills: Trade[] = []
  private activity: number[] = []
  private last = -1
  private count = 0
  private centre = ORIGIN
  private readonly colours: Record<'depth' | 'you' | 'ink' | 'soft' | 'alert' | 'paper', string>
  private repaint: () => void = () => undefined

  constructor(private readonly host: HTMLElement, private labels: ChartLabels, private readonly points?: number) {
    const css = getComputedStyle(document.documentElement)
    const c = (name: string) => css.getPropertyValue(name).trim()
    this.colours = { depth: c('--depth'), you: c('--you'), ink: c('--ink'), soft: c('--soft'), alert: c('--alert'), paper: c('--paper') }
    this.picture.width = POINTS
    this.picture.height = RANGE
    const brush = this.picture.getContext('2d')
    if (!brush) throw new Error('no 2d canvas')
    this.brush = brush
    this.chart = createChart(host, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: this.colours.paper }, textColor: '#131722', attributionLogo: true, fontFamily: c('--font') },
      grid: { vertLines: { visible: false }, horzLines: { color: '#e9edf2' } },
      timeScale: { visible: false, fixLeftEdge: false, rightOffset: 0 },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0, bottom: 0.1 } },
      crosshair: { mode: CrosshairMode.Hidden },
      handleScroll: false,
      handleScale: false,
    })
    this.line = this.chart.addSeries(LineSeries, {
      color: '#2962ff', lineWidth: 2, priceLineStyle: LineStyle.Dotted, priceLineColor: '#2962ff',
      priceFormat: { type: 'custom', minMove: 0.01, formatter: (p: number) => this.labels.price(p) },
      autoscaleInfoProvider: () => ({ priceRange: { minValue: this.centre - HALF_VIEW, maxValue: this.centre + HALF_VIEW } }),
    })
    const view = (zOrder: 'bottom' | 'top', draw: (t: Target) => void): IPrimitivePaneView => ({ zOrder: () => zOrder, renderer: () => ({ draw }) })
    const views = [view('bottom', (t) => this.drawDepth(t)), view('top', (t) => this.drawPlayer(t))]
    this.line.attachPrimitive({ paneViews: () => views, attached: ({ requestUpdate }) => { this.repaint = requestUpdate } })
  }

  setLabels(labels: ChartLabels): void { this.labels = labels; this.repaint() }

  clear(): void {
    this.quotes = []
    this.fills = []
    this.activity = []
    this.last = -1
    this.count = 0
    this.centre = ORIGIN
    this.brush.clearRect(0, 0, POINTS, RANGE)
    this.line.setData([])
  }

  // Call every POINT steps.
  push(session: Session, state: State): Trade[] {
    const at = state.now / POINT
    const trades = session.trades()
    const { from, bids, asks } = session.depth()
    this.brush.fillStyle = this.colours.depth
    for (let i = 0; i < bids.length; i++) {
      const v = (bids[i] ?? 0) + (asks[i] ?? 0)
      if (v === 0) continue
      this.brush.globalAlpha = v >= 9 ? 0.34 : v >= 4 ? 0.13 : 0.05
      this.brush.fillRect(at, LOW + RANGE - 1 - (from + i), 1, 1)
    }
    this.quotes[at] = { bid: state.bid, ask: state.ask }
    this.activity[at] = new Set(trades.map((t) => t.step)).size
    for (const t of trades) if (t.mine) this.fills.push(t)
    this.centre = this.last < 0 ? state.mid : this.centre + (state.mid - this.centre) * 0.09
    this.line.update({ time: (1e9 + at) as UTCTimestamp, value: state.mid })
    this.last = at
    this.count++
    this.show()
    return trades
  }

  show(): void {
    if (this.last < 0) return
    const narrow = this.host.clientWidth < 600
    const points = this.points ?? (narrow ? 130 : 320)
    const end = this.count - 1
    this.chart.timeScale().setVisibleLogicalRange({ from: end - points, to: end + points * (narrow ? 0.5 : 0.17) })
  }

  private x(at: number): number {
    const scale = this.chart.timeScale()
    return scale.logicalToCoordinate((this.count - 1 - (this.last - at)) as never) ?? -1e4
  }
  private y(price: number): number { return this.line.priceToCoordinate(price) ?? -1e4 }

  private drawDepth(target: Target): void {
    target.useMediaCoordinateSpace(({ context: g, mediaSize }) => {
      if (this.last < 0) return
      const top = this.centre + HALF_VIEW + 8
      const bottom = this.centre - HALF_VIEW - 12
      const y1 = this.y(top)
      const y2 = this.y(bottom)
      const from = Math.max(0, this.last - 420)
      g.imageSmoothingEnabled = false
      const w = this.x(1) - this.x(0)
      g.drawImage(this.picture, from, LOW + RANGE - 0.5 - top, this.last - from + 1, top - bottom, this.x(from) - w / 2, y1, (this.last - from + 1) * w, y2 - y1)
      // Trades per point, at the bottom: a burst can be seen coming.
      for (let i = from; i <= this.last; i++) {
        let n = 0
        for (let k = 0; k < 4; k++) n += this.activity[i - k] ?? 0
        if (n === 0) continue
        g.fillStyle = n >= 7 ? this.colours.alert : this.colours.soft
        g.globalAlpha = n >= 7 ? 0.95 : 0.4
        const h = Math.min(n, 14) * 3
        g.fillRect(this.x(i) - w / 2, mediaSize.height - h, Math.max(1, w * 0.8), h)
      }
      g.globalAlpha = 1
    })
  }

  private drawPlayer(target: Target): void {
    target.useMediaCoordinateSpace(({ context: g, mediaSize }) => {
      if (this.last < 0) return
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
      g.fillStyle = this.colours.you; g.globalAlpha = 0.1; g.fill(); g.globalAlpha = 1
      g.strokeStyle = this.colours.you; g.lineWidth = 1.5
      for (const pick of [(q: Quote) => q.ask, (q: Quote) => q.bid]) { g.beginPath(); trace(pick); g.stroke() }

      for (const f of this.fills) {
        const at = Math.ceil(f.step / POINT)
        if (at < from) continue
        // The taker bought: the player sold, so the arrow points down.
        const [x, y, d] = [this.x(at), this.y(f.price), f.side > 0 ? -1 : 1]
        g.beginPath(); g.moveTo(x, y); g.lineTo(x - 4.5, y + 8 * d); g.lineTo(x + 4.5, y + 8 * d); g.closePath()
        g.fillStyle = this.colours.you; g.fill()
        g.strokeStyle = this.colours.paper; g.lineWidth = 1; g.stroke()
      }

      const q = this.quotes[this.last]
      if (!q || q.bid < 0) return
      const x = this.x(this.last + 1)
      g.font = `600 13px ${getComputedStyle(document.documentElement).getPropertyValue('--font')}`
      g.textBaseline = 'middle'
      const chip = (text: string, y: number) => {
        const wide = g.measureText(text).width + 14
        const left = Math.min(x + 6, mediaSize.width - wide)
        const cy = Math.max(12, Math.min(mediaSize.height - 14, y))
        g.fillStyle = this.colours.you
        g.beginPath(); g.roundRect(left, cy - 11, wide, 22, 2); g.fill()
        g.fillStyle = '#fff'
        g.fillText(text, left + 7, cy + 0.5)
      }
      // Keep the two labels apart when the prices are close.
      const [ya, yb] = [this.y(q.ask), this.y(q.bid)]
      const gap = Math.max(0, 25 - (yb - ya)) / 2
      chip(this.labels.ask, ya - gap)
      chip(this.labels.bid, yb + gap)
    })
  }
}
