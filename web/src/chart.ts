import { clamp, palette, person, sheet, smooth } from './canvas'
import { LIMIT, crowd, direction, type Crowd, type Distance, type Session, type State, type Trade } from './game'
import { Jumps, Mood, groupResults, jumpResult, look, markout, type Eye } from './picture'
import { POINT } from './point'

// The live chart, drawn by hand on a 2D canvas. On the left the last seconds of
// the price between the player's two prices. On the right the people who want to
// trade now: those who buy above the price, those who sell below it.
const SETTLE = 100 // steps after which the result of a trade is read
const MOST = 32 // people drawn on one side
const PAUSE = 60 // the engine's `requote_steps`
const REST = 100 // the engine's `rest_steps`

interface Quote { bid: number | null; ask: number | null; far: boolean }
interface Fill extends Trade { result: number | null }
export interface ChartLabels {
  buy: string
  sell: string
  full: string
  buying: (n: number) => string
  selling: (n: number) => string
  allBuy: string
  allSell: string
  jump: (cents: number) => string
  result: (euros: number) => string
  resting: string
  falseAlarm: string
  price: (ticks: number) => string
  euros: (value: number) => string
}
export interface Mark { step: number; price: number; text: string }

export class MarketChart {
  private readonly canvas: HTMLCanvasElement
  private g!: CanvasRenderingContext2D
  private w = 0
  private h = 0
  private mids: number[] = []
  private gains: number[] = []
  private quotes: Quote[] = []
  private crowds: Crowd[] = []
  private recent: Trade[] = []
  private fills: Fill[] = []
  private jumps = new Jumps()
  private mood = new Mood()
  private marks: Mark[] = []
  private distance: Distance = 'normal'
  private first = -1
  private last = -1
  private ahead = 0
  private eye: Eye | null = null
  private frozen = false
  private painted = 0
  private quiet = false
  private struck = -1
  private exits: { step: number; euros: number; mid: number; up: boolean }[] = []
  private paid = 0
  private alarm = 0 // the step of the last sign of a one-way crowd, 0 for none
  private pressure = 0 // how long it lasted
  private calmed = -1000 // when a crowd turned out to announce nothing
  private moods: Mood['now'][] = [] // the colour of the crowd at each point
  private safe: number[] = [] // the player's total without the price of the exits
  private settled = false
  private cleared = -1
  private band: [number, number] | null = null // the seconds a still picture is about
  onLoss: (euros: number) => void = () => undefined // a jump that hurt
  private readonly here = { buys: new Float32Array(MOST), sells: new Float32Array(MOST) } // 0 absent, 1 arrived
  private readonly c = palette()

  constructor(host: HTMLElement, private labels: ChartLabels, private readonly calm: () => boolean = () => false) {
    this.canvas = document.createElement('canvas')
    this.canvas.setAttribute('aria-hidden', 'true')
    host.append(this.canvas)
    new ResizeObserver(() => this.draw()).observe(host)
  }

  // In the lesson: its first card gives the margin of a round trip, another
  // amount beside each trade would only confuse.
  hideResults(yes: boolean): void { this.quiet = yes }
  setLabels(labels: ChartLabels): void { this.labels = labels; this.draw() }

  clear(): void {
    this.mids = []
    this.gains = []
    this.safe = []
    this.cleared = -1
    this.quotes = []
    this.crowds = []
    this.moods = []
    this.band = null
    this.recent = []
    this.fills = []
    this.jumps = new Jumps()
    this.mood = new Mood()
    this.marks = []
    this.distance = 'normal'
    this.first = -1
    this.last = -1
    this.ahead = 0
    this.struck = -1
    this.exits = []
    this.paid = 0
    this.alarm = 0
    this.pressure = 0
    this.calmed = -1000
    this.eye = null
    this.frozen = false
    this.here.buys.fill(0)
    this.here.sells.fill(0)
  }

  // Call every POINT steps.
  push(session: Session, state: State): Trade[] {
    const at = state.now / POINT
    const trades = session.trades()
    if (this.first < 0) { this.first = at; this.paid = state.exits }
    this.last = at
    this.distance = state.distance
    this.mids[at] = state.mid
    this.gains[at] = state.euros
    this.safe[at] = state.euros - state.exits
    // At the limit the engine has withdrawn that order: do not draw it.
    this.quotes[at] = { bid: state.bid >= 0 && state.position < LIMIT ? state.bid : null, ask: state.ask >= 0 && state.position > -LIMIT ? state.ask : null, far: state.distance === 'far' }
    this.recent = [...this.recent, ...trades].filter((t) => t.step > state.now - 40)
    const now = crowd(this.recent, state.now)
    this.crowds[at] = now
    this.mood.see(state.now, direction(now))
    this.moods[at] = this.mood.now
    for (const t of trades) if (t.mine) this.fills.push({ ...t, result: null })
    for (const f of this.fills) if (f.result === null && state.now >= f.step + SETTLE) f.result = markout(f, state.mid)
    if (state.exits !== this.paid) { this.exits.push({ step: state.now, euros: state.exits - this.paid, mid: state.mid, up: this.y(state.mid) > this.h / 2 }); this.paid = state.exits }
    this.jumps.push(at, state.mid)
    const jump = this.jumps.latest
    // What announced a jump goes with it: the next colour is a new crowd.
    if (jump && jump.start !== this.cleared && at - jump.end >= 2) { this.cleared = jump.start; this.recent = []; this.mood = new Mood() }
    // A crowd that went one way for a good second, then nothing: it was a false alarm.
    if (direction(now)) { this.alarm = state.now; this.pressure += POINT }
    if (this.alarm && ((jump && jump.end * POINT > this.alarm - 60) || direction(now) === 0)) { this.alarm = 0; this.pressure = 0 }
    if (this.alarm && state.now - this.alarm > 90) { if (this.pressure > 120) this.calmed = state.now; this.alarm = 0; this.pressure = 0 }
    if (!this.frozen && jump && jump.start !== this.struck) {
      const lost = jumpResult(this.safe, jump)
      if (lost < -15) { this.struck = jump.start; this.onLoss(lost) }
    }
    if (!this.frozen) {
      let [low, high] = [state.mid, state.mid]
      for (let i = Math.max(this.first, at - this.points); i <= at; i++) { const m = this.mids[i] ?? state.mid; low = Math.min(low, m); high = Math.max(high, m) }
      this.eye = look(this.eye, state.mid, { low, high })
    }
    return trades
  }

  // Draws the present. `ahead` is how far the clock is into the next point, 0 to 1.
  show(ahead = 0, settled = false): void {
    this.ahead = ahead
    this.settled = settled // stopped for a while: nobody half arrived
    this.draw()
  }

  // Show everything pushed so far as one still picture, with numbered marks.
  still(low: number, high: number, marks: Mark[], band: [number, number]): void {
    this.frozen = true
    this.eye = { centre: (low + high) / 2, reach: (high - low) / 2 + 9 }
    this.marks = marks
    this.band = band
    this.draw()
  }

  // +1 when nearly all buy, -1 when nearly all sell: the price should follow.
  get crowdWay(): number { return this.mood.now ?? 0 }

  private get small(): boolean { return this.w < 700 }
  // Where the present is: the past on its left, the people on its right.
  private get head(): number { return this.frozen ? this.w - 96 : Math.round(this.w * (this.small ? 0.56 : 0.64)) }
  private get points(): number { return this.frozen ? Math.max(1, this.last - this.first) : this.small ? 120 : 260 }
  private get from(): number { return Math.max(this.first, this.last - this.points - 2) }
  private get strip(): number { return this.frozen ? 64 : 0 }

  private x(at: number): number { return this.head - (this.last + this.ahead - at) * (this.head / this.points) }
  private y(price: number): number {
    const { centre, reach } = this.eye ?? { centre: 0, reach: 1 }
    const room = this.h - this.strip
    return room / 2 - ((price - centre) / reach) * (room / 2)
  }

  private draw(): void {
    const board = sheet(this.canvas)
    if (!board) return
    this.g = board.g
    this.w = board.w
    this.h = board.h
    const { g, w, h, c } = this
    g.fillStyle = c.paper
    g.fillRect(0, 0, w, h)
    if (this.last < 0 || !this.eye || h < 90) return
    g.lineJoin = 'round'
    g.textBaseline = 'middle'
    g.textAlign = 'left'
    if (!this.frozen) this.drawPeople()
    g.save()
    g.beginPath()
    g.rect(0, 0, this.frozen ? w : this.head, h - this.strip)
    g.clip()
    if (!this.frozen) this.drawField()
    else if (this.band) {
      const [a, b] = this.band.map((step) => this.x(step / POINT))
      g.fillStyle = c.bad
      g.globalAlpha = 0.14
      g.fillRect(a ?? 0, 0, (b ?? 0) - (a ?? 0), h)
      g.globalAlpha = 1
    }
    this.drawQuotes()
    this.drawPrice()
    this.drawFills()
    g.restore()
    this.drawExits()
    if (!this.frozen) this.drawJump()
    this.drawMarks()
    this.drawTags()
    if (this.frozen) this.drawStrip()
  }

  private drawPrice(): void {
    const { g, c } = this
    g.beginPath()
    for (let i = this.from; i <= this.last; i++) g.lineTo(this.x(i), this.y(this.mids[i] ?? 0))
    g.strokeStyle = c.ink
    g.lineWidth = this.small ? 2.4 : 3
    g.stroke()
  }

  // A price of the player, or null when it is out of the market.
  private quote(i: number, side: 'bid' | 'ask'): number | null {
    const q = this.quotes[i]
    return !q || q.far ? null : q[side]
  }

  // The engraved lines of the home page: straight far away, closer and closer
  // to the shape of the price as they come near it. A crowd leaves its colour
  // on its side: orange just before a jump, one sees what it announced.
  private drawField(): void {
    const { g, c } = this
    const xs = [0]
    const at = [this.from]
    const edges: Record<'ask' | 'bid', number[]> = { ask: [], bid: [] }
    const EVERY = 3
    for (let i = this.from; i <= this.last; i += EVERY) {
      xs.push(this.x(i))
      at.push(i)
      for (const side of ['ask', 'bid'] as const) {
        let sum = 0
        let count = 0
        for (let k = Math.max(this.from, i - 5); k <= Math.min(this.last, i + 5); k++, count++) sum += this.quote(k, side) ?? (this.mids[k] ?? 0) + (side === 'ask' ? 3 : -3)
        edges[side].push(this.y(sum / count))
      }
    }
    xs.push(this.head)
    at.push(this.last)
    for (const side of ['ask', 'bid'] as const) {
      const edge = edges[side]
      edge.push(edge.at(-1) ?? 0)
      edge.unshift(edge[0] ?? 0)
      const bound = side === 'ask' ? -10 : this.h + 10
      const rows = Math.round(this.h / (this.small ? 34 : 38))
      const tint = (k: number) => {
        const mood = this.moods[at[k] ?? 0] ?? null
        return mood === 0 ? c.good : mood === (side === 'ask' ? 1 : -1) ? c.bad : c.rule
      }
      g.lineWidth = 1
      for (let from = 0; from < edge.length - 1;) {
        const colour = tint(from + 1)
        let to = from + 1
        while (to < edge.length - 1 && tint(to + 1) === colour) to++
        g.beginPath()
        for (let r = 1; r <= rows; r++) {
          const u = r / rows
          for (let k = from; k <= to; k++) {
            const e = edge[k] ?? 0
            const y = e + (bound - e) * u
            if (k > from) g.lineTo(xs[k] ?? 0, y)
            else g.moveTo(xs[k] ?? 0, y)
          }
        }
        g.strokeStyle = colour
        g.globalAlpha = colour === c.rule ? 1 : 0.55
        g.stroke()
        from = to
      }
      g.globalAlpha = 1
    }
  }

  private drawQuotes(): void {
    const { g, c } = this
    const lane = (i: number, side: 'bid' | 'ask') => clamp(this.y(this.quote(i, side) ?? 0), -3, this.h - this.strip + 3)
    // The lane between the two prices, one shape per stretch where both exist.
    g.fillStyle = c.lane
    for (let i = this.from; i <= this.last; i++) {
      const start = i
      while (i <= this.last && this.quote(i, 'bid') !== null && this.quote(i, 'ask') !== null) i++
      if (i === start) continue
      g.beginPath()
      for (let k = start; k < i; k++) { const y = lane(k, 'ask'); g.lineTo(this.x(k), y); g.lineTo(this.x(k + 1), y) }
      for (let k = i - 1; k >= start; k--) { const y = lane(k, 'bid'); g.lineTo(this.x(k + 1), y); g.lineTo(this.x(k), y) }
      g.fill()
    }
    g.strokeStyle = c.ink
    g.lineWidth = 1.5
    for (const side of ['ask', 'bid'] as const) {
      g.beginPath()
      let drawing = false
      for (let i = this.from; i <= this.last; i++) {
        if (this.quote(i, side) === null) { drawing = false; continue }
        const y = lane(i, side)
        if (drawing) g.lineTo(this.x(i), y)
        else g.moveTo(this.x(i), y)
        g.lineTo(this.x(i + 1), y)
        drawing = true
      }
      g.stroke()
    }
  }

  private drawFills(): void {
    const { g, c } = this
    for (const f of this.fills) {
      if (f.step / POINT < this.from) continue
      // The customer bought: the player sold, so the arrow comes down from above.
      const [x, y, d] = [this.x(f.step / POINT), this.y(f.price), f.side > 0 ? -1 : 1]
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x - 5.5, y + 9 * d)
      g.lineTo(x + 5.5, y + 9 * d)
      g.fillStyle = c.ink
      g.fill()
    }
    if (this.frozen || this.quiet) return
    for (const r of groupResults(this.fills, ((this.small ? 58 : 74) / (this.head / this.points)) * POINT)) {
      if (r.step / POINT < this.from || Math.round(r.euros) === 0) continue
      const y = r.side > 0 ? this.y(r.high) - 25 : this.y(r.low) + 25
      // The price of an exit goes first.
      if (this.exits.some((e) => Math.abs(this.x(e.step / POINT) - this.x(r.step / POINT)) < 44 && Math.abs(this.chipY(e) - y) < 24)) continue
      if (y < 16 || y > this.h - 16) continue
      // It pops when it appears, so that a gain is felt and not only read.
      const age = (this.last + this.ahead) * POINT - r.step - SETTLE
      const pop = this.calm() ? 0 : 0.45 * (1 - smooth(clamp(age / 28)))
      this.chip(this.labels.euros(r.euros), Math.max(24, this.x(r.step / POINT)), clamp(y, 11, this.h - 11), r.euros < 0, 1 + pop)
    }
  }

  // The amount of an exit stays on the side where it first appeared.
  private chipY(e: { mid: number; up: boolean }): number { return this.y(e.mid) + (e.up ? -24 : 24) }

  // Where the player emptied the stock, and what it cost.
  private drawExits(): void {
    const { g, c } = this
    for (const e of this.exits) {
      const x = this.x(e.step / POINT)
      if (x < 0) continue
      const y = this.y(e.mid)
      g.strokeStyle = c.ink
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(x - 6, y - 6); g.lineTo(x + 6, y + 6)
      g.moveTo(x + 6, y - 6); g.lineTo(x - 6, y + 6)
      g.stroke()
      const beside = this.chipY(e)
      if (this.quiet || beside < 14 || beside > this.h - 14) continue
      const age = (this.last + this.ahead) * POINT - e.step
      this.chip(this.labels.euros(e.euros), clamp(x, 24, this.head - 24), beside, true, 1 + (this.calm() ? 0 : 0.45 * (1 - smooth(clamp(age / 28)))))
    }
  }

  // Gains in green on paper, losses in white on ink: never by colour alone.
  private chip(text: string, x: number, y: number, loss: boolean, scale: number): void {
    const { g, c } = this
    g.font = `600 ${(this.small ? 13 : 15) * scale}px ${c.font}`
    const wide = g.measureText(text).width + 8
    if (loss) {
      g.fillStyle = c.ink
      g.fillRect(x - wide / 2, y - 10 * scale, wide, 20 * scale)
    } else {
      // A thin halo keeps it readable without hiding what is behind.
      g.strokeStyle = c.paper
      g.lineWidth = 5
      g.strokeText(text, x - wide / 2 + 4, y + 1)
    }
    g.fillStyle = loss ? c.paper : c.good
    g.fillText(text, x - wide / 2 + 4, y + 1)
  }

  // A jump: how far the price went, and what it did to the player.
  private drawJump(): void {
    const { g, c } = this
    const jump = this.jumps.latest
    const since = this.last * POINT - this.calmed
    if (since < 200) {
      g.font = `600 ${this.small ? 14 : 16}px ${c.font}`
      const wide = g.measureText(this.labels.falseAlarm).width + 20
      const x = this.head - wide - 8
      g.fillStyle = c.ink
      g.fillRect(x, 9, wide, 30)
      g.fillStyle = c.paper
      g.fillText(this.labels.falseAlarm, x + 10, 25)
    }
    if (!jump || this.last - jump.end > 60 || jump.end < this.from) return
    const move = Math.sign(jump.to - jump.from) * Math.round(Math.abs(jump.to - jump.from)) // as the lesson rounds it
    const euros = Math.round(jumpResult(this.safe, jump))
    const [one, two] = [this.labels.jump(move), this.labels.result(euros)]
    g.font = `600 ${this.small ? 14 : 16}px ${c.font}`
    const [a, b] = [g.measureText(one).width + 16, g.measureText(two).width + 16]
    const x = clamp(this.x(jump.end) - a - 14, 4, this.head - a - b - 6)
    const y = move > 0 ? 24 : this.h - 24 // where the price is not
    g.fillStyle = c.paper
    g.fillRect(x, y - 15, a, 30)
    g.fillStyle = euros < -5 ? c.bad : euros > 5 ? c.good : c.soft
    g.fillRect(x + a, y - 15, b, 30)
    g.strokeStyle = c.ink
    g.lineWidth = 1.5
    g.strokeRect(x, y - 15, a + b, 30)
    g.fillStyle = c.ink
    g.fillText(one, x + 8, y + 1)
    g.fillStyle = c.paper
    g.fillText(two, x + a + 8, y + 1)
  }

  private drawMarks(): void {
    const { g, c } = this
    g.textAlign = 'center'
    g.font = `600 13px ${c.font}`
    let [px, py] = [-99, -99]
    for (const m of this.marks) {
      const y = this.y(m.price)
      let x = Math.max(14, this.x(m.step / POINT))
      if (Math.abs(x - px) < 28 && Math.abs(y - py) < 28) x = px + 28
      ;[px, py] = [x, y]
      g.fillStyle = c.paper
      g.beginPath(); g.arc(x, y, 14, 0, 7); g.fill()
      g.fillStyle = c.bad
      g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill()
      g.fillStyle = c.paper
      g.fillText(m.text, x, y + 1)
    }
    g.textAlign = 'left'
  }

  // The market price in the lane, the player's two prices on each side of it.
  private drawTags(): void {
    const { g, c, labels } = this
    const mid = this.mids[this.last] ?? 0
    const y = this.y(mid)
    const x = this.head
    g.fillStyle = c.ink
    g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fill()
    const q = this.quotes[this.last]
    if (this.frozen || !q) {
      g.font = `600 15px ${c.font}`
      g.fillText(labels.price(mid), x + 12, y + 1)
      return
    }
    const wide = this.w - x
    const tall = this.small ? 30 : 36
    const far = this.distance === 'far' // at the edges, out of the crowd
    const now = this.last * POINT
    const rest = now - (this.exits.at(-1)?.step ?? -1000) < REST
    // Once served, a customer frees the price a moment later: the plate says so.
    const served = (side: 1 | -1) => this.fills.some((f) => f.side === side && now - f.step < PAUSE)
    const plate = (name: string, value: number | null, top: number, dim: boolean) => {
      const none = value === null
      const idle = !none && dim
      g.fillStyle = none ? c.rule : idle ? c.soft : c.ink
      g.fillRect(x, top, wide, tall)
      g.fillStyle = none ? c.ink : c.paper
      g.font = `500 ${this.small ? 13 : 16}px ${c.font}`
      g.fillText(none ? labels.full : name, x + 10, top + tall / 2 + 1)
      if (none) return
      g.font = `600 ${this.small ? 17 : 21}px ${c.font}`
      g.textAlign = 'right'
      g.fillText(labels.price(value), this.w - (this.small ? 10 : 18), top + tall / 2 + 1)
      g.textAlign = 'left'
    }
    if (q.ask === null && q.bid === null) return
    // Outside their price, and never off the picture: far away means at the edge.
    const least = this.small ? 13 : 15
    const above = Math.min(y - least, q.ask === null ? y - least : this.y(q.ask))
    const below = Math.max(y + least, q.bid === null ? y + least : this.y(q.bid))
    plate(rest ? labels.resting : labels.sell, q.ask, far ? 0 : Math.max(0, above - tall), rest || served(1))
    plate(rest ? labels.resting : labels.buy, q.bid, far ? this.h - tall : Math.min(this.h - tall, below), rest || served(-1))
    g.fillStyle = c.lane
    const [t, b] = [Math.max(tall, above), Math.min(this.h - tall, below)]
    if (!far) g.fillRect(x, t, wide, b - t)
    g.fillStyle = c.ink
    g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fill()
    g.font = `600 ${this.small ? 14 : 17}px ${c.font}`
    if (y > tall + 8 && y < this.h - tall - 8) g.fillText(labels.price(mid), x + 12, y + 1)
  }

  // One person per customer of the last 0.4 s. Orange: nearly all go the same
  // way. Green: they come from both sides.
  private drawPeople(): void {
    const { g, c, labels } = this
    const x = this.head
    const wide = this.w - x
    const y = this.y(this.mids[this.last] ?? 0)
    const now = this.crowds[this.last] ?? { buys: 0, sells: 0 }
    const time = performance.now()
    const dt = clamp((time - this.painted) / 1000, 0, 0.1)
    this.painted = time
    const far = this.distance === 'far'
    const tall = this.small ? 30 : 36
    const q = this.quotes[this.last]
    // From far away the player's prices are behind the crowd, at the edges.
    const least = this.small ? 13 : 15
    const gap = (up: boolean) => {
      if (far) return this.small ? 20 : 26
      const price = up ? q?.ask : q?.bid
      return Math.max(least, price == null ? 0 : (y - this.y(price)) * (up ? 1 : -1)) + tall
    }
    const lean = far ? tall : 0
    for (const side of ['buys', 'sells'] as const) {
      const up = side === 'buys'
      const [start, end] = up ? [y - gap(true), lean] : [y + gap(false), this.h - lean] // from the price outwards
      const room = Math.abs(end - start)
      const mine = this.mood.now === (up ? 1 : -1)
      const both = this.mood.now === 0
      const loud = mine || both
      if (loud) {
        g.fillStyle = both ? c.good : c.bad
        g.fillRect(x, Math.min(start, end), wide, room)
      }
      const n = Math.min(MOST, now[side])
      const head = this.small ? 38 : 50 // the number, next to the price it concerns
      const s = this.small ? 23 : 32
      const pitch = s * 0.86
      const columns = Math.max(1, Math.floor((wide - 16) / pitch))
      const deep = s * 1.18
      const rows = Math.max(0, Math.floor((room - head) / deep))
      const way = up ? -1 : 1
      const here = this.here[side]
      g.save()
      g.beginPath()
      g.rect(x, Math.min(start, end), wide, room)
      g.clip()
      for (let k = 0; k < MOST; k++) {
        const goal = k < n ? 1 : 0
        const was = here[k] ?? 0
        // Whoever is served leaves at once: the figures always match the number.
        here[k] = goal === 0 || this.calm() || this.settled ? goal : clamp(was + 14 * dt)
        const a = smooth(here[k] ?? 0)
        const row = Math.floor(k / columns)
        if (a < 0.02 || row >= rows) continue
        g.globalAlpha = a
        // They come in from the right and queue at the price.
        person(g, x + 10 + pitch * ((k % columns) + 0.5) + (1 - a) * 12, start + way * (head + deep * (row + 0.5)), s, loud ? c.paper : c.ink)
      }
      g.globalAlpha = 1
      if (room > head) {
        const line = start + (way * head) / 2
        g.fillStyle = loud ? c.paper : c.ink
        g.font = `600 ${this.small ? 25 : 34}px ${c.font}`
        const count = String(now[side])
        g.fillText(count, x + 10, line + 1)
        const after = x + 17 + g.measureText(count).width
        const words = mine && now[side] > 2 * now[up ? 'sells' : 'buys'] ? (up ? labels.allBuy : labels.allSell) : (up ? labels.buying : labels.selling)(now[side])
        g.font = `600 ${this.small ? 13 : 17}px ${c.font}`
        const cut = words.lastIndexOf(' ')
        if (cut > 0 && this.small) { g.fillText(words.slice(0, cut), after, line - 7); g.fillText(words.slice(cut + 1), after, line + 8) }
        else g.fillText(words, after, line + 2)
      }
      g.restore()
    }
  }

  // In the still picture, the crowd as it grew: buyers above, sellers below.
  private drawStrip(): void {
    const { g, c } = this
    const axis = this.h - this.strip / 2
    const unit = (this.strip / 2 - 3) / MOST
    g.fillStyle = c.ink
    g.fillRect(0, this.h - this.strip, this.w, 1)
    for (const side of ['buys', 'sells'] as const) {
      for (let i = this.from; i <= this.last; i++) {
        const now = this.crowds[i] ?? { buys: 0, sells: 0 }
        const n = now[side] * unit
        const way = direction(now)
        g.fillStyle = way === (side === 'buys' ? 1 : -1) ? c.bad : way === 0 ? c.good : c.soft
        const wide = Math.max(1, this.head / this.points - 0.8)
        g.fillRect(this.x(i) - wide, side === 'buys' ? axis - n : axis, wide, n)
      }
    }
    g.fillStyle = c.ink
    g.fillRect(0, axis - 0.5, this.head, 1)
    g.font = `500 13px ${c.font}`
    g.fillText(this.labels.buying(2), this.head + 10, axis - 14)
    g.fillText(this.labels.selling(2), this.head + 10, axis + 15)
  }
}
