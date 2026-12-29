import { palette, sheet } from './canvas'

// The seal of a minute: an engraved rosette whose waves are the two curves of
// money. Time turns once around it. The same minute gives the same seal.
export function drawSeal(canvas: HTMLCanvasElement, mine: readonly number[], theirs: readonly number[], won: boolean, centre: string): void {
  const board = sheet(canvas)
  if (!board || mine.length < 2) return
  const { g, w, h } = board
  const c = palette()
  const radius = Math.min(w, h) / 2 - 3
  const all = [...mine, ...theirs]
  const [low, high] = [Math.min(...all), Math.max(...all)]
  const turns = 720
  // Smoothed, and closed on itself so that the ring has no seam.
  const read = (values: readonly number[], u: number) => {
    let sum = 0
    for (let k = -4; k <= 4; k++) sum += values[Math.max(0, Math.min(values.length - 1, Math.round((u + k * 0.004) * (values.length - 1))))] ?? 0
    return (sum / 9 - low) / (high - low || 1)
  }
  const closed = (values: readonly number[], u: number) => {
    const blend = Math.max(0, (u - 0.9) / 0.1)
    return read(values, u) * (1 - blend) + read(values, 0) * blend
  }
  const ring = (values: readonly number[], from: number, to: number, petals: number, lines: number, colour: string, width: number) => {
    g.strokeStyle = colour
    g.lineWidth = width
    const wave = Array.from({ length: turns + 1 }, (_, i) => closed(values, i / turns))
    for (let j = 0; j < lines; j++) {
      g.beginPath()
      for (let i = 0; i <= turns; i++) {
        const a = (i / turns) * Math.PI * 2 - Math.PI / 2
        const swing = Math.sin((i / turns) * Math.PI * 2 * petals + (j / lines) * Math.PI * 2)
        const r = radius * (from + (to - from) * (0.5 + 0.5 * swing * (0.25 + 0.75 * (wave[i] ?? 0))))
        g.lineTo(w / 2 + r * Math.cos(a), h / 2 + r * Math.sin(a))
      }
      g.stroke()
    }
  }
  g.clearRect(0, 0, w, h)
  const fine = radius > 160 ? 0.8 : 0.6
  ring(theirs, 0.66, 0.98, 24, 5, c.soft, fine)
  ring(mine, 0.25, 0.8, 9, 10, won ? c['good-line'] : c['bad-line'], fine * 1.25)
  g.strokeStyle = c.ink
  g.lineWidth = 1.5
  for (const r of [1, 0.22]) { g.beginPath(); g.arc(w / 2, h / 2, radius * r, 0, 7); g.stroke() }
  g.fillStyle = c.ink
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = `700 ${radius * (centre.length > 5 ? 0.095 : 0.115)}px ${c.font}`
  g.fillText(centre, w / 2, h / 2 + radius * 0.012)
}
