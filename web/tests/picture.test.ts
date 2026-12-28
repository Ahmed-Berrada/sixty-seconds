import { TEXTS } from '../src/i18n'
import { expect, it } from 'vitest'
import { Jumps, groupResults, markout, scaleTo, jumpResult } from '../src/picture'
import type { Trade } from '../src/game'

const trade = (step: number, side: 1 | -1, price: number): Trade => ({ step, side, price, qty: 1, mine: true })

it('opens the scale quickly, closes it slowly, and never zooms on noise', () => {
  const calm = scaleTo(null, { low: 100, high: 104 })
  expect(calm.high - calm.low).toBe(24)
  const jump = scaleTo(calm, { low: 60, high: 104 })
  expect(calm.low - jump.low).toBeGreaterThan(8)
  const after = scaleTo(jump, { low: 100, high: 104 })
  expect(after.low - jump.low).toBeLessThan(2)
})

it('values a trade against the market that follows it', () => {
  expect(markout(trade(0, 1, 105), 100)).toBe(5) // sold at 105, now worth 100
  expect(markout(trade(0, -1, 95), 75)).toBe(-20) // bought at 95, now worth 75
})

it('adds neighbouring results of one side and loses none', () => {
  const fills = [trade(10, 1, 105), trade(12, -1, 95), trade(20, 1, 106), trade(200, 1, 104)].map((t, i) => ({ ...t, result: i + 1 }))
  const groups = groupResults(fills, 50)
  expect(groups.map((g) => [g.step, g.side, g.euros])).toEqual([[10, 1, 4], [12, -1, 2], [200, 1, 4]])
  expect(groups[0]).toMatchObject({ low: 105, high: 106 })
})

it('measures a whole jump, not a piece of it', () => {
  const jumps = new Jumps()
  const path = [...Array<number>(10).fill(100), 96, 92, 88, 84, 80, 80, 80, 80, 80, 80, 80, 80]
  path.forEach((mid, i) => jumps.push(i, mid))
  expect(jumps.latest).toMatchObject({ from: 100, to: 80, end: 14 })
})

it('gives what a jump changed, on the chart and in the lesson alike', () => {
  const jump = { start: 1, end: 3, from: 100, to: 84 }
  expect(jumpResult([0, 10, 2, -6, -6, -6, -6, -6, 50], jump)).toBe(-16)
  expect(jumpResult([0, 10, 2, -6], jump)).toBe(-16) // the minute stops there
  expect(TEXTS.fr.lessonJump(16, false, -16, 80)).toMatch(/que 16.€.*80.€/)
  expect(TEXTS.fr.lessonJump(16, false, 0, 80)).toMatch(/coûte rien/)
  expect(TEXTS.en.lessonJump(16, true, 16, 80)).toMatch(/earns you €16/)
})
