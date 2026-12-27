import { expect, it } from 'vitest'
import { refine, seeded, type Point } from '../src/fractal'

it('each step triples the segments and keeps the known points', () => {
  let points: Point[] = [[0, 0], [1, 1]]
  const random = seeded(1963)
  for (let g = 1; g <= 6; g++) {
    const { from, to } = refine(points, random)
    expect(to).toHaveLength(3 ** g + 1)
    expect(from).toHaveLength(to.length)
    points.forEach(([x, y], i) => {
      expect(to[i * 3]?.[0]).toBeCloseTo(x, 9)
      expect(to[i * 3]?.[1]).toBeCloseTo(y, 9)
    })
    points = to
  }
  // Every move scales like a random walk: height squared equals duration.
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1] as Point, points[i] as Point]
    expect((b[1] - a[1]) ** 2 / (b[0] - a[0])).toBeCloseTo(1, 6)
  }
})
