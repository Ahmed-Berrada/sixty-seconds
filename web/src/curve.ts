// The minute as two money curves. Drawn stretched: the texts are outside.
export function drawCurve(host: SVGSVGElement, mine: readonly number[], theirs: readonly number[], worst: [number, number] | null): { high: number; low: number; zero: number } {
  const all = [0, ...mine, ...theirs]
  const [low, high] = [Math.min(...all) - 10, Math.max(...all) + 10]
  const n = Math.max(1, mine.length - 1)
  const y = (v: number) => (100 * (high - v)) / (high - low)
  const make = (name: string, attributes: Record<string, string | number>) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name)
    for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, String(v))
    return el
  }
  const path = (values: readonly number[]) => values.map((v, i) => `${i ? 'L' : 'M'}${((100 * i) / n).toFixed(2)} ${y(v).toFixed(2)}`).join('')
  host.setAttribute('viewBox', '0 0 100 100')
  host.setAttribute('preserveAspectRatio', 'none')
  host.replaceChildren(
    ...(worst ? [make('rect', { class: 'zone', x: (100 * worst[0]) / n, y: 0, width: (100 * (worst[1] - worst[0])) / n, height: 100 })] : []),
    make('line', { class: 'zero', x1: 0, x2: 100, y1: y(0), y2: y(0) }),
    make('path', { class: 'robot', d: path(theirs) }),
    make('path', { class: 'you', d: path(mine) }),
  )
  return { high, low, zero: y(0) }
}
