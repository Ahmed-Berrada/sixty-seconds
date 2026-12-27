import { readFileSync } from 'node:fs'
import { beforeAll, expect, it } from 'vitest'
import createEngine from '../src/engine/engine.js'
import { POINT } from '../src/point'
import { SKEW_STEP, START_WIDTH, STEPS, STEP_MS, Session, type RawEngine } from '../src/game'
import { TEXTS } from '../src/i18n'
import { LESSON_STEPS, Lesson } from '../src/lesson'
import { tell } from '../src/story'

let raw: RawEngine
const constant = (name: string) => Number(new RegExp(`${name} = (\\d+)`).exec(readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8'))?.[1])
beforeAll(async () => {
  const wasmBinary = readFileSync(new URL('../src/engine/engine.wasm', import.meta.url))
  raw = (await createEngine({ wasmBinary } as never)) as unknown as RawEngine
})

// Does what each card asks, one press at a time.
function follow(seed: number): { texts: string[]; seconds: number[]; mids: number[]; stocks: number[]; euros: number[] } {
  const session = new Session(raw, seed)
  const lesson = new Lesson(String)
  const texts: string[] = []
  const seconds: number[] = []
  const mids: number[] = []
  const stocks: number[] = []
  const euros: number[] = []
  session.open(false)
  let [width, skew] = [START_WIDTH, 0]
  while (!session.state().done) {
    session.step(POINT)
    if (!lesson.watch(session.state(), session.trades())) continue
    const card = lesson.card(TEXTS.fr)
    texts.push(card.text)
    mids.push(session.state().mid)
    stocks.push(Math.abs(session.state().position))
    euros.push(session.state().euros)
    seconds.push((session.state().now * STEP_MS) / 1000)
    if (card.last) break
    while (card.key && !lesson.satisfied(width, skew)) {
      width += card.key === 'wider' ? 1 : card.key === 'tighter' ? -1 : 0
      skew += card.key === 'higher' ? SKEW_STEP : card.key === 'lower' ? -SKEW_STEP : 0
      session.quotes(width, skew)
      session.step(POINT)
      lesson.observe(session.state(), session.trades())
    }
    lesson.next()
    session.open(lesson.open)
  }
  session.free()
  return { texts, seconds, mids, stocks, euros }
}

it('shows every idea of the lesson, in under 25 seconds of market', () => {
  const { texts, seconds, mids, stocks, euros } = follow(constant('LESSON_SEED'))
  expect(texts).toHaveLength(LESSON_STEPS + 1)
  expect(texts.every(Boolean)).toBe(true)
  expect(texts.at(-1)).toBe(TEXTS.fr.lesson11)
  expect(seconds.at(-1)).toBeLessThan(25)
  // Closed at first, no jump before the card about jumps, a stock that really
  // empties, time to see the crowd, and a player who obeys ends up ahead.
  expect(Math.max(...mids.slice(0, 9)) - Math.min(...mids.slice(0, 9))).toBeLessThan(8)
  expect(stocks.slice(0, 2)).toEqual([0, 0])
  expect(stocks[7]).toBeLessThanOrEqual(1)
  expect((seconds[9] ?? 0) - (seconds[8] ?? 0)).toBeGreaterThan(0.8)
  expect((euros[8] ?? 0) - (euros[9] ?? 0)).toBeLessThan(15)
  expect(euros.at(-1)).toBeGreaterThan(20)
})

it('explains the worst moment with figures that hold together', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const s = new Session(raw, seed)
    s.step(STEPS)
    const state = s.state()
    s.free()
    const story = tell(raw, seed, [], state)
    if (!story) continue
    expect(story.cost).toBeLessThanOrEqual(-10)
    expect(story.from).toBeLessThan(story.marks.stock.step)
    expect(story.until).toBeGreaterThan(story.marks.end.step)
    if (story.sign) expect(Math.sign(story.sign.buys - story.sign.sells)).toBe(Math.sign(story.move))
    if (story.wider !== null) expect(story.wider).toBeGreaterThan(story.cost)
  }
})
