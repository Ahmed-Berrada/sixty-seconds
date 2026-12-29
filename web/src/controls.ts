import { DISTANCES, type Button, type Distance } from './game'

// Four buttons, one key each, one press each: nothing to hold, nothing to repeat.
const KEYS: Record<string, Button> = { '1': 'near', '2': 'normal', '3': 'far', ' ': 'empty', '4': 'empty' }

export class Controls {
  enabled = false
  allow: Button | null = null // the lesson asks for one button at a time
  current: Distance = 'normal'

  constructor(private readonly pressed: (button: Button) => void) {}

  press(button: Button): void {
    if (this.enabled && (!this.allow || this.allow === button)) this.pressed(button)
  }

  button(el: HTMLElement, button: Button): void {
    // On contact, not on release: a tenth of a second counts here.
    el.addEventListener('pointerdown', (e) => { if (e.button === 0) this.press(button) })
    // A click must not take the focus: Space would then press that button again
    // instead of emptying the stock.
    el.addEventListener('mousedown', (e) => e.preventDefault())
    // Keyboard and assistive technology send a click without a pointer.
    el.addEventListener('click', (e) => { if (e.detail === 0) this.press(button) })
    el.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  keys(target: Window): void {
    target.addEventListener('keydown', (e) => {
      if (!this.enabled || e.altKey || e.ctrlKey || e.metaKey) return
      const at = DISTANCES.indexOf(this.current)
      const button = e.key === 'ArrowRight' ? DISTANCES[at + 1] : e.key === 'ArrowLeft' ? DISTANCES[at - 1] : KEYS[e.key]
      // Space also presses the focused button: only once.
      if (e.key === ' ' && (e.target as HTMLElement).closest?.('button')) return
      if (!button) return
      e.preventDefault()
      if (!e.repeat) this.press(button) // a key held down is one press
    })
  }
}
