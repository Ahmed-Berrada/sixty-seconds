import { clamp, palette, sheet, smooth } from './canvas'
import { crowd, direction, STEPS, Session, type RawEngine, type Trade } from './game'
import { Mood } from './picture'
import { POINT } from './point'

// The plate of the home page: two families of engraved lines, parted by a price.
// Nothing here is made up: a real minute is being played by the best robot. The
// lines swell where the seconds left are written, and on the side of a crowd.
interface Point { mid: number; bid: number; ask: number; buys: number; sells: number; way: number | null }
interface Hit { at: number; price: number; up: boolean }
const DOTS = 4 // pixels between two samples of a line

export function drawPlate(canvas: HTMLCanvasElement, raw: RawEngine, still: () => boolean, names: () => { sell: string; buy: string; price: (ticks: number) => string }): (on: boolean) => void {
  const c = palette()
  const points: Point[] = []
  let hits: Hit[] = []
  let recent: Trade[] = []
  let mood = new Mood()
  let session: Session | null = null
  let shift = 0 // keeps the price unbroken from one minute to the next
  let eye = 0
  let frame = 0
  let clock = 0
  let drawn = 0

  function next(): void {
    const end = points.at(-1)
    session?.free()
    session = new Session(raw, 1 + Math.floor(Math.random() * 1e9), 'master')
    recent = []
    mood = new Mood()
    shift = 0
    if (end) shift = end.mid - session.state().mid
  }
  function step(): void {
    if (!session || session.state().now >= STEPS - POINT) next()
    if (!session) return
    session.step(POINT)
    const s = session.state()
    const trades = session.trades()
    recent = [...recent, ...trades].filter((t) => t.step > s.now - 40)
    const now = crowd(recent, s.now)
    mood.see(s.now, direction(now))
    const last = points.at(-1)
    const ease = (a: number | undefined, b: number) => (a === undefined ? b : a + (b - a) * 0.25)
    // Far prices would open the plate in two: they are held inside it.
    const bid = Math.max(s.bid < 0 ? s.mid - 3 : s.bid, s.mid - 7) + shift
    const ask = Math.min(s.ask < 0 ? s.mid + 3 : s.ask, s.mid + 7) + shift
    points.push({ mid: s.mid + shift, bid: ease(last?.bid, bid), ask: ease(last?.ask, ask), way: mood.now, buys: ease(last?.buys, now.buys), sells: ease(last?.sells, now.sells) })
    if (trades.some((t) => t.mine)) hits.push({ at: points.length, price: 0, up: trades.find((t) => t.mine)?.side === 1 })
    if (points.length > 900) { points.splice(0, 300); hits = hits.map((h) => ({ ...h, at: h.at - 300 })).filter((h) => h.at > 0) }
  }
  next()
  for (let i = 0; i < STEPS / POINT; i++) step()
  next()
  for (let i = 0; i < 20; i++) step()

  // Where the digits are, from 0 to 1 per pixel.
  const masks = new Map<string, Float32Array>()
  function digits(text: string, w: number, h: number, x: number, size: number): Float32Array {
    const key = `${text} ${w} ${h}`
    const known = masks.get(key)
    if (known) return known
    const board = document.createElement('canvas')
    board.width = w
    board.height = h
    const out = new Float32Array(w * h)
    const g = board.getContext('2d', { willReadFrequently: true })
    if (g) {
      g.font = `700 ${size}px ${c.font}`
      if ('fontStretch' in g) g.fontStretch = w < 700 ? 'normal' : 'expanded'
      g.textAlign = 'center'
      const m = g.measureText(text)
      g.fillText(text, x, h * 0.35 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2)
      const data = g.getImageData(0, 0, w, h).data
      for (let i = 0; i < out.length; i++) out[i] = (data[i * 4 + 3] ?? 0) / 255
    }
    if (masks.size > 4) masks.clear()
    masks.set(key, out)
    return out
  }

  function draw(ahead: number): void {
    const board = sheet(canvas)
    const last = points.length - 1
    if (!board || !session || last < 10) return
    const { g, w: W, h: H } = board
    const [w, h] = [Math.floor(W), Math.floor(H)]
    const small = w < 700
    const head = w - (small ? 84 : 190)
    const span = small ? 190 : 420 // points on show
    const tick = h / (small ? 92 : 80)
    const middle = 0.74 // the number stands above the price, whole
    const p = (i: number): Point => points[Math.max(0, Math.min(last, i))] as Point
    eye = eye === 0 ? p(last).mid : eye + (p(last).mid - eye) * 0.08
    // A jump bends towards the edge of the plate without ever reaching it.
    const Y = (v: number) => { const d = (eye - v) * tick; const room = h * (d > 0 ? 0.13 : 0.4); return h * middle + room * Math.tanh(d / room) }
    const n = Math.floor(w / DOTS) + 2
    const col = (k: number) => Math.min(last, last + ahead - ((head - k * DOTS) / head) * span)
    const at = (k: number, get: (q: Point) => number) => { const i = col(k); const a = Math.floor(i); return get(p(a)) + (get(p(a + 1)) - get(p(a))) * (i - a) }
    const [up, down, mid, buys, sells] = Array.from({ length: 5 }, () => new Float32Array(n)) as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array]
    for (let k = 0; k < n; k++) {
      up[k] = Y(at(k, (q) => q.ask))
      down[k] = Y(at(k, (q) => q.bid))
      mid[k] = ((up[k] ?? 0) + (down[k] ?? 0)) / 2
      buys[k] = clamp(at(k, (q) => q.buys) / 22)
      sells[k] = clamp(at(k, (q) => q.sells) / 22)
    }
    g.fillStyle = c.paper
    g.fillRect(0, 0, W, H)

    const left = Math.max(1, Math.ceil((STEPS - session.state().now) / 100))
    const size = small ? Math.min(h * 0.72, head * 0.78) : Math.min(h * 0.74, w * 0.4)
    const mask = digits(String(left), w, h, small ? head * 0.52 : w * 0.45, size)
    const pitch = small ? 4.6 : 6.4
    const cy = h * middle
    for (const side of [-1, 1] as const) {
      const room = side < 0 ? cy : h - cy
      const rows = Math.ceil(room / pitch) + 3
      const edge = side < 0 ? up : down
      const near = side < 0 ? buys : sells
      let before: Float32Array | null = null
      const lines = new Path2D()
      for (let i = 0; i < rows; i++) {
        const u = ((i + 0.4) * pitch) / room
        const row = new Float32Array(n)
        for (let k = 0; k < n; k++) {
          const e = edge[k] ?? 0
          // A line far from the price is straight; the closer, the more it follows.
          row[k] = e + (cy + side * room * 1.08 - e) * u
        }
        const line = before
        before = row
        if (!line) continue
        const thick = new Float32Array(n)
        for (let k = 0; k < n; k++) {
          const y = line[k] ?? 0
          const free = Math.abs((row[k] ?? 0) - y)
          const crowded = near[k] ?? 0
          const inside = y >= 0 && y < h && k * DOTS < w ? (mask[Math.floor(y) * w + k * DOTS] ?? 0) : 0
          thick[k] = Math.min(0.55 + 2.2 * crowded * crowded * Math.exp(-u * 3) + inside * free * 0.62, Math.max(0.4, free * 0.8)) / 2
        }
        lines.moveTo(0, (line[0] ?? 0) - (thick[0] ?? 0))
        for (let k = 1; k < n; k++) lines.lineTo(k * DOTS, (line[k] ?? 0) - (thick[k] ?? 0))
        for (let k = n - 1; k >= 0; k--) lines.lineTo(k * DOTS, (line[k] ?? 0) + (thick[k] ?? 0))
        lines.closePath()
      }
      // Green, and orange where a crowd announces a jump: the colours of the game.
      const alert = new Path2D()
      const calm = new Path2D()
      for (let k = 0; k < n; k++) (p(Math.floor(col(k))).way === -side ? alert : calm).rect((k - 0.5) * DOTS, 0, DOTS + 0.5, h)
      for (const [where, colour] of [[calm, c['good-line']], [alert, c['bad-line']]] as const) {
        g.save()
        g.clip(where)
        g.fillStyle = colour
        g.fill(lines)
        g.restore()
      }
    }

    // The lane between the two prices stays blank, for the price itself.
    g.save()
    g.beginPath()
    g.rect(0, 0, head, h)
    g.clip()
    g.beginPath()
    for (let k = 0; k < n; k++) g.lineTo(k * DOTS, up[k] ?? 0)
    for (let k = n - 1; k >= 0; k--) g.lineTo(k * DOTS, down[k] ?? 0)
    g.fillStyle = c.lane
    g.fill()
    g.strokeStyle = c.ink
    g.lineWidth = 1.5
    for (const edge of [up, down]) { g.beginPath(); for (let k = 0; k < n; k++) g.lineTo(k * DOTS, edge[k] ?? 0); g.stroke() }
    const X = (i: number) => head - ((last + ahead - i) / span) * head
    g.beginPath()
    for (let i = Math.max(0, last - span - 1); i <= last; i++) g.lineTo(X(i), Y(p(i).mid))
    g.lineWidth = small ? 2.2 : 2.8
    g.lineJoin = 'round'
    g.stroke()
    g.fillStyle = c.ink
    for (const hit of hits) {
      const x = X(hit.at)
      if (x < 0) continue
      const y = Y(hit.up ? p(hit.at).ask : p(hit.at).bid)
      const d = hit.up ? -1 : 1
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - 4.5, y + 8 * d); g.lineTo(x + 4.5, y + 8 * d); g.fill()
    }
    g.restore()
    const [yTop, yLow] = [Y(p(last).ask), Y(p(last).bid)]
    const say = names()
    const tag = (y: number, name: string, value: number) => {
      const wide = small ? 78 : 176
      g.fillStyle = c.ink
      g.fillRect(head + 4, y - (small ? 19 : 17), wide, small ? 38 : 34)
      g.fillStyle = c.paper
      g.textBaseline = 'middle'
      g.font = `500 ${small ? 12 : 15}px ${c.font}`
      g.fillText(name, head + 12, small ? y - 8 : y + 1)
      g.font = `600 ${small ? 16 : 19}px ${c.font}`
      if (small) g.fillText(say.price(value), head + 12, y + 9)
      else { g.textAlign = 'right'; g.fillText(say.price(value), head + 4 + wide - 10, y + 1); g.textAlign = 'left' }
    }
    const reach = small ? 21 : 19
    const centre = (yTop + yLow) / 2
    tag(Math.min(yTop, centre - reach), say.sell, Math.round(p(last).ask - shift))
    tag(Math.max(yLow, centre + reach), say.buy, Math.round(p(last).bid - shift))
    g.beginPath(); g.arc(head, Y(p(last).mid), 5, 0, 7); g.fillStyle = c.ink; g.fill()
  }

  const loop = (now: number) => {
    frame = requestAnimationFrame(loop)
    if (now - clock > 400) clock = now - 50
    while (now - clock >= POINT * 10) { clock += POINT * 10; step() }
    // Thirty frames a second are enough here, and kinder to a phone.
    if (now - drawn < 24) return
    drawn = now
    draw(clamp((now - clock) / (POINT * 10)))
  }
  new ResizeObserver(() => { masks.clear(); draw(0) }).observe(canvas)
  void document.fonts.ready.then(() => { masks.clear(); draw(0) })
  return (on) => {
    cancelAnimationFrame(frame)
    if (on && !still()) { clock = performance.now(); frame = requestAnimationFrame(loop) }
    else if (on) draw(0)
  }
}

// From one page to the next: the engraved lines swell until they are solid ink,
// and thin out again over the new page.
export function turn(canvas: HTMLCanvasElement, still: boolean, change: () => void): void {
  if (still) { change(); return }
  const { ink } = palette()
  canvas.hidden = false
  const began = performance.now()
  let changed = false
  const draw = (now: number) => {
    const k = clamp((now - began) / 460)
    const board = sheet(canvas)
    if (k >= 0.5 && !changed) { changed = true; change() }
    if (board) {
      const { g, w, h } = board
      const pitch = w < 700 ? 11 : 15
      g.clearRect(0, 0, w, h)
      g.fillStyle = ink
      g.beginPath()
      for (let y = pitch / 2; y < h + pitch; y += pitch) {
        const edge: [number, number][] = []
        for (let x = 0; x <= w + 32; x += 32) {
          const wave = clamp(k * 1.5 - (x / w) * 0.35 - (y / h) * 0.15)
          const full = smooth(clamp(Math.sin(Math.PI * wave) * 1.5))
          edge.push([x, ((pitch + 1.5) * full) / 2])
        }
        // At the instant of the change the whole page is ink.
        const solid = Math.abs(k - 0.5) < 0.05 ? (pitch + 1.5) / 2 : 0
        edge.forEach(([x, t], i) => (i ? g.lineTo(x, y - Math.max(t, solid)) : g.moveTo(x, y - Math.max(t, solid))))
        for (const [x, t] of [...edge].reverse()) g.lineTo(x, y + Math.max(t, solid))
        g.closePath()
      }
      g.fill()
    }
    if (k < 1) requestAnimationFrame(draw)
    else { canvas.hidden = true; if (!changed) change() }
  }
  requestAnimationFrame(draw)
}
