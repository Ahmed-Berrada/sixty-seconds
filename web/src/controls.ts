import { MAX_SKEW, SKEW_STEP, START_WIDTH, WIDTHS } from './game'
import type { Key } from './lesson'

// Every input ends up here as one step of width or of height.
export class Controls {
  width = START_WIDTH
  skew = 0
  enabled = false
  allow: ((key: Key) => boolean) | null = null // the lesson asks for one button at a time
  private readonly stops: (() => void)[] = []

  constructor(private readonly changed: (width: number, skew: number) => void) {}

  reset(): void { this.width = START_WIDTH; this.skew = 0; this.releaseAll() }

  nudge(dw: number, ds: number): void {
    if (!this.enabled) return
    if (this.allow) {
      if (dw && !this.allow(dw < 0 ? 'tighter' : 'wider')) dw = 0
      if (ds && !this.allow(ds < 0 ? 'lower' : 'higher')) ds = 0
      if (!dw && !ds) return
    }
    this.width = Math.max(0, Math.min(WIDTHS.length - 1, this.width + dw))
    this.skew = Math.max(-MAX_SKEW, Math.min(MAX_SKEW, this.skew + ds * SKEW_STEP))
    this.changed(this.width, this.skew)
  }

  centre(): void {
    if (!this.enabled || this.allow) return
    this.skew = 0
    this.changed(this.width, this.skew)
  }

  releaseAll(): void { for (const s of this.stops) s() }

  button(el: HTMLElement, dw: number, ds: number): void {
    let timer = 0
    const stop = () => { clearInterval(timer); timer = 0 }
    this.stops.push(stop)
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      e.preventDefault()
      stop()
      this.nudge(dw, ds)
      let held = 0
      timer = window.setInterval(() => { if (++held > 2) this.nudge(dw, ds) }, 120)
      if (e.isTrusted) el.setPointerCapture(e.pointerId)
    })
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(name, stop)
    el.addEventListener('contextmenu', (e) => e.preventDefault())
    // Keyboard and assistive technology send a click without a pointer.
    el.addEventListener('click', (e) => { if (e.detail === 0) this.nudge(dw, ds) })
  }

  keys(target: Window): void {
    const map: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }
    target.addEventListener('keydown', (e) => {
      if (!this.enabled || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.key === '0') { this.centre(); return }
      const move = map[e.key]
      if (!move) return
      e.preventDefault()
      this.nudge(...move)
    })
  }

  // Drag: sideways for the width, up and down for the height. Wheel: the width.
  surface(el: HTMLElement): void {
    let from: { x: number; y: number; id: number } | null = null
    const end = () => { from = null }
    this.stops.push(end)
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled || (e.target as Element).closest('a')) return
      from = { x: e.clientX, y: e.clientY, id: e.pointerId }
      if (e.isTrusted) el.setPointerCapture(e.pointerId)
    })
    el.addEventListener('pointermove', (e) => {
      if (!from || e.pointerId !== from.id) return
      const [stepX, stepY] = [40, 28]
      const dx = Math.trunc((e.clientX - from.x) / stepX)
      const dy = Math.trunc((from.y - e.clientY) / stepY)
      if (dx === 0 && dy === 0) return
      from.x += dx * stepX
      from.y -= dy * stepY
      this.nudge(dx, dy)
    })
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(name, end)
    let wheel = 0
    el.addEventListener('wheel', (e) => {
      if (!this.enabled) return
      e.preventDefault()
      wheel += e.deltaY * (e.deltaMode === 1 ? 33 : 1)
      const n = Math.trunc(wheel / 100)
      if (n) { wheel -= n * 100; this.nudge(Math.sign(n), 0) }
    }, { passive: false })
  }
}
