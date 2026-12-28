import type { Lang, Text } from './i18n'
import type { Progress } from './verify'

const ROWS = 8 // one per robot

// One square per game: grey, then green when this browser finds the trades g++ found.
export function showProof(canvas: HTMLCanvasElement, button: HTMLButtonElement, out: HTMLElement, now: () => { lang: Lang; t: Text }): () => void {
  let state: Progress = { done: 0, all: 400, same: [], ms: 0 }
  const draw = () => {
    const g = canvas.getContext('2d')
    if (!g || canvas.clientWidth === 0) return
    const css = getComputedStyle(document.documentElement)
    const [good, bad, rule] = ['--good', '--bad', '--rule'].map((n) => css.getPropertyValue(n).trim()) as [string, string, string]
    const ratio = Math.min(2, devicePixelRatio || 1)
    const columns = canvas.clientWidth < 500 ? 25 : 50
    const rows = (ROWS * 50) / columns
    const cell = canvas.clientWidth / columns
    canvas.style.height = `${cell * rows}px`
    canvas.width = Math.round(canvas.clientWidth * ratio)
    canvas.height = Math.round(cell * rows * ratio)
    g.setTransform(ratio, 0, 0, ratio, 0, 0)
    for (let i = 0; i < state.all; i++) {
      g.fillStyle = i >= state.done ? rule : state.same[i] ? good : bad
      g.fillRect((i % columns) * cell + 1, Math.floor(i / columns) * cell + 1, cell - 2, cell - 2)
    }
  }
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
  button.addEventListener('click', () => void (async () => {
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
  })())
  return say
}
