import { TEXTS } from '../src/i18n'
import { expect, it } from 'vitest'
import { Jumps, Mood, groupResults, jumpResult, look, markout } from '../src/picture'
import type { Trade } from '../src/game'

const trade = (step: number, side: 1 | -1, price: number): Trade => ({ step, side, price, qty: 1, mine: true })

it('opens the view quickly, closes it slowly, and keeps the price in the middle', () => {
  const calm = look(null, 100, { low: 98, high: 102 })
  expect(calm).toEqual({ centre: 100, reach: 13 })
  const jump = look(calm, 80, { low: 80, high: 102 })
  expect(jump.reach - calm.reach).toBeGreaterThan(1.5)
  expect(jump.centre).toBeLessThan(calm.centre)
  const after = look(jump, 80, { low: 79, high: 81 })
  expect(jump.reach - after.reach).toBeLessThan(1)
  let eye = calm
  for (let i = 0; i < 60; i++) eye = look(eye, 80, { low: 80, high: 80 })
  expect(eye.centre).toBeCloseTo(80, 1)
})

it('keeps a crowd in colour for a moment, and changes side at once', () => {
  const mood = new Mood()
  mood.see(0, -1)
  mood.see(20, null)
  expect(mood.now).toBe(-1)
  mood.see(25, 1)
  expect(mood.now).toBe(1)
  mood.see(60, null)
  expect(mood.now).toBe(null)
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
  expect(TEXTS.fr.lessonJump(16, 500, 80)).toMatch(/80.€.*50.€/)
  expect(TEXTS.en.lessonJump(16, 500, 80)).toMatch(/€80.*€50/)
})
