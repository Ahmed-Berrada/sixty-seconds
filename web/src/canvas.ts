// What every drawing of the page shares.
export type Ink = 'paper' | 'lane' | 'ink' | 'soft' | 'rule' | 'good' | 'bad' | 'good-line' | 'bad-line'
export type Palette = Record<Ink, string>

// One palette for every drawing: a change of theme rewrites it in place.
let shared: (Palette & { font: string }) | null = null
export const palette = (): Palette & { font: string } => (shared ??= read())
export function repaint(): void { if (shared) Object.assign(shared, read()) }

function read(): Palette & { font: string } {
  const css = getComputedStyle(document.documentElement)
  const c = (name: string) => css.getPropertyValue(`--${name}`).trim()
  return {
    paper: c('paper'), lane: c('lane'), ink: c('ink'), soft: c('soft'), rule: c('rule'), good: c('good'), bad: c('bad'),
    'good-line': c('good-line'), 'bad-line': c('bad-line'), font: c('font'),
  }
}

export interface Sheet { g: CanvasRenderingContext2D; w: number; h: number }
// Matches the bitmap to the element. Reading the size is cheap, setting it is not.
export function sheet(canvas: HTMLCanvasElement): Sheet | null {
  const g = canvas.getContext('2d')
  const [w, h] = [canvas.clientWidth, canvas.clientHeight]
  if (!g || w === 0 || h === 0) return null
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const [W, H] = [Math.round(w * ratio), Math.round(h * ratio)]
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H }
  g.setTransform(ratio, 0, 0, ratio, 0, 0)
  return { g, w, h }
}
export const clamp = (v: number, low = 0, high = 1): number => Math.max(low, Math.min(high, v))
export const smooth = (t: number): number => t * t * (3 - 2 * t)

// Someone standing, `s` pixels tall: a head and shoulders. (x, y) is the middle.
export function person(g: CanvasRenderingContext2D, x: number, y: number, s: number, colour: string): void {
  g.fillStyle = colour
  g.beginPath()
  g.arc(x, y - s * 0.27, s * 0.2, 0, 7)
  g.fill()
  g.beginPath()
  g.moveTo(x - s * 0.34, y + s * 0.5)
  g.lineTo(x - s * 0.34, y + s * 0.26)
  g.quadraticCurveTo(x - s * 0.34, y, x, y)
  g.quadraticCurveTo(x + s * 0.34, y, x + s * 0.34, y + s * 0.26)
  g.lineTo(x + s * 0.34, y + s * 0.5)
  g.fill()
}
