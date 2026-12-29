import { palette, sheet } from './canvas'
import type { Lang, Text } from './i18n'
import type { Progress } from './verify'

const COLUMNS = 25
const ROWS = 16

// One square per game. Each carries a piece of an engraving: when every game
// has been found identical, the number they make can be read.
export function showProof(canvas: HTMLCanvasElement, button: HTMLButtonElement, out: HTMLElement, now: () => { lang: Lang; t: Text }): { say: () => void; run: () => void } {
  let state: Progress = { done: 0, all: 400, same: [], ms: 0 }
  let plate: HTMLCanvasElement | null = null
  const c = palette()
  function engrave(w: number, h: number): HTMLCanvasElement {
    const ratio = Math.min(2, devicePixelRatio || 1)
    const layer = (paint: (g: CanvasRenderingContext2D) => void) => {
      const board = document.createElement('canvas')
      board.width = Math.round(w * ratio)
      board.height = Math.round(h * ratio)
      const g = board.getContext('2d')
      if (g) { g.scale(ratio, ratio); paint(g) }
      return board
    }
    const pitch = w > 500 ? 6.4 : 4.4
    const lines = (g: CanvasRenderingContext2D, angle: number, width: number, colour: string) => {
      g.save()
      g.translate(w / 2, h / 2)
      g.rotate(angle)
      g.fillStyle = colour
      for (let y = -w; y < w; y += pitch) g.fillRect(-w, y, 2 * w, width)
      g.restore()
    }
    const number = layer((g) => {
      lines(g, -Math.PI / 4, pitch * 0.7, c.ink)
      g.globalCompositeOperation = 'destination-in'
      g.font = `700 ${h * 0.8}px ${c.font}`
      g.textAlign = 'center'
      const m = g.measureText('400')
      g.translate(w / 2, h / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2)
      g.fillText('400', 0, 0, w * 0.92)
    })
    return layer((g) => { lines(g, Math.PI / 4, pitch * 0.24, c['good-line']); g.drawImage(number, 0, 0, w, h) })
  }
  const draw = () => {
    const board = sheet(canvas)
    if (!board) return
    const { g, w, h } = board
    if (!plate || plate.width !== canvas.width || plate.height !== canvas.height) plate = engrave(w, h)
    const k = canvas.width / w
    const [cw, ch] = [w / COLUMNS, h / ROWS]
    g.clearRect(0, 0, w, h)
    for (let i = 0; i < state.all; i++) {
      const [x, y] = [(i % COLUMNS) * cw, Math.floor(i / COLUMNS) * ch]
      if (i >= state.done || !state.same[i]) {
        g.fillStyle = i >= state.done ? c.rule : c.bad
        g.globalAlpha = i >= state.done ? 0.45 : 1
        g.fillRect(x + 0.5, y + 0.5, cw - 1.5, ch - 1.5)
        g.globalAlpha = 1
      } else {
        g.fillStyle = c.lane
        g.fillRect(x, y, cw - 1, ch - 1)
        g.drawImage(plate, x * k, y * k, (cw - 1) * k, (ch - 1) * k, x, y, cw - 1, ch - 1)
      }
    }
  }
  void document.fonts.ready.then(() => { plate = null; draw() })
  let broken = false
  const say = () => {
    const { lang, t } = now()
    if (broken) { out.textContent = t.verifyFailed; return }
    const number = (n: number, digits: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: digits }).format(n)
    const same = state.same.filter(Boolean).length
    if (state.done === state.all) out.textContent = t.verified(same, state.all, number(state.ms / 1000, 1), number(Math.round((1000 * state.all) / state.ms), 0))
    else if (state.done > 0) out.textContent = t.verifying(state.done, state.all)
  }
  new ResizeObserver(draw).observe(canvas)
  addEventListener('repaint', () => { plate = null; draw() })
  const run = () => void (async () => {
    if (button.disabled) return
    button.disabled = true
    broken = false
    try {
      const reply = await fetch('./fingerprints.txt')
      if (!reply.ok) throw new Error(String(reply.status))
      const worker = new Worker(new URL('./verify.ts', import.meta.url), { type: 'module' })
      await new Promise<void>((done, fail) => {
        worker.onerror = () => fail(new Error('worker'))
        worker.onmessage = (e: MessageEvent<Progress | null>) => {
          if (!e.data) { fail(new Error('engine')); return }
          state = e.data
          draw()
          say()
          if (state.done === state.all) done()
        }
        void reply.text().then((text) => worker.postMessage(text), fail)
      }).finally(() => worker.terminate())
    } catch {
      broken = true
      say()
    }
    button.disabled = false
  })()
  button.addEventListener('click', run)
  return { say, run }
}
