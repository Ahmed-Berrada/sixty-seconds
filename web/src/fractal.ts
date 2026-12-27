// Mandelbrot's cartoon of a price: replace a straight move by three moves (up,
// down, up), then do the same to each of them, and again. The points 4/9 and 5/9
// in time, 2/3 and 1/3 in price keep the scaling of a random walk. The order of
// the three moves is shuffled at each step, as he did, to break the regularity.
export type Point = readonly [number, number]

const PIECES: readonly Point[] = [[4 / 9, 2 / 3], [1 / 9, -1 / 3], [4 / 9, 2 / 3]]
const ORDERS = [[0, 1, 2], [1, 0, 2], [0, 2, 1]] as const

export function refine(points: readonly Point[], random: () => number): { from: Point[]; to: Point[] } {
  const from: Point[] = []
  const to: Point[] = []
  const first = points[0]
  if (!first) return { from, to }
  from.push(first)
  to.push(first)
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point
    const b = points[i] as Point
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    let [x, y] = [0, 0]
    const order = ORDERS[Math.floor(random() * ORDERS.length)] ?? ORDERS[0]
    for (const k of order) {
      const piece = PIECES[k] as Point
      x += piece[0]
      y += piece[1]
      to.push([a[0] + dx * x, a[1] + dy * y])
      from.push([a[0] + dx * x, a[1] + dy * x]) // same instant, still on the straight line
    }
  }
  return { from, to }
}

export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const DEPTH = 6
const GROW_MS = 1000
const REST_MS = 260
const HOLD_MS = 5200

export function drawFractal(canvas: HTMLCanvasElement, still: boolean): () => void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => undefined
  const css = getComputedStyle(document.documentElement)
  const ink = css.getPropertyValue('--ink').trim()
  const accent = css.getPropertyValue('--accent').trim()
  const stages: { from: Point[]; to: Point[] }[] = []
  let seed = 1963
  let start = performance.now()
  let frame = 0
  let onScreen = true

  const build = () => {
    stages.length = 0
    let points: Point[] = [[0, 0], [1, 1]]
    const random = seeded(seed)
    for (let g = 0; g < DEPTH; g++) {
      const stage = refine(points, random)
      stages.push(stage)
      points = stage.to
    }
  }

  const paint = (elapsed: number) => {
    const ratio = Math.min(devicePixelRatio, 2)
    const { clientWidth: w, clientHeight: h } = canvas
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio)
      canvas.height = Math.round(h * ratio)
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const pad = 10
    // The shuffled curve can leave the [0, 1] band: keep room above and below.
    const X = (x: number) => pad + x * (w - 2 * pad)
    const Y = (y: number) => h - pad - ((y + 0.55) / 2.1) * (h - 2 * pad)
    const line = (points: readonly Point[], colour: string, width: number, alpha: number) => {
      ctx.beginPath()
      points.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))))
      ctx.strokeStyle = colour
      ctx.lineWidth = width
      ctx.globalAlpha = alpha
      ctx.lineJoin = 'round'
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    const at = elapsed / (GROW_MS + REST_MS)
    const g = Math.min(DEPTH - 1, Math.floor(at))
    const local = Math.min(1, ((at - g) * (GROW_MS + REST_MS)) / GROW_MS)
    const ease = local < 0.5 ? 4 * local ** 3 : 1 - (-2 * local + 2) ** 3 / 2
    line([[0, 0], [1, 1]], ink, 1, 0.16)
    for (let i = 0; i < Math.min(g, 3); i++) line(stages[i]?.to ?? [], i === 0 ? accent : ink, 1, i === 0 ? 0.55 : 0.13)
    const stage = stages[g]
    if (stage) line(stage.to.map((p, i) => [p[0], (stage.from[i]?.[1] ?? 0) * (1 - ease) + p[1] * ease] as Point), ink, 1.5, 1)
  }

  const full = DEPTH * (GROW_MS + REST_MS)
  const tick = (now: number) => {
    if (now - start > full + HOLD_MS) {
      seed = (seed * 31 + 7) >>> 0
      build()
      start = now
    }
    if (onScreen && now - start < full + 100) paint(now - start)
    frame = requestAnimationFrame(tick)
  }
  const repaint = () => paint(still ? full : Math.min(performance.now() - start, full))
  build()
  const size = new ResizeObserver(repaint)
  size.observe(canvas)
  const seen = new IntersectionObserver(([e]) => { onScreen = e?.isIntersecting ?? true })
  seen.observe(canvas)
  if (still) paint(full)
  else frame = requestAnimationFrame(tick)
  return () => { cancelAnimationFrame(frame); size.disconnect(); seen.disconnect() }
}
