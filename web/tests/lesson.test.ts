import { readFileSync } from 'node:fs'
import { beforeAll, expect, it } from 'vitest'
import createEngine from '../src/engine/engine.js'
import { POINT } from '../src/point'
import { SKEW_STEP, START_WIDTH, STEPS, STEP_MS, Session, cleared, type RawEngine } from '../src/game'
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
function follow(seed: number): { texts: string[]; seconds: number[]; mids: number[]; stocks: number[]; euros: number[]; moved: number; lateFills: number } {
  let lateFills = 0 // trades after the card that says to step away
  const session = new Session(raw, seed)
  const lesson = new Lesson(String)
  const texts: string[] = []
  const seconds: number[] = []
  const mids: number[] = []
  const stocks: number[] = []
  const euros: number[] = []
  session.open(false)
  let [width, skew] = [START_WIDTH, 0]
  const advance = () => {
    const before = session.state().position
    session.step(POINT)
    if (cleared(before, session.state().position, skew)) { skew = 0; session.quotes(width, 0) }
  }
  while (!session.state().done) {
    advance()
    const trades = session.trades()
    if (texts.length === 4) lateFills += trades.filter((t) => t.mine).length
    if (!lesson.watch(session.state(), trades)) continue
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
      advance()
      lesson.observe(session.state(), session.trades())
    }
    lesson.next()
    session.open(lesson.open)
  }
  session.free()
  const moved = Math.abs((mids[4] ?? 0) - (mids[3] ?? 0))
  return { texts, seconds, mids, stocks, euros, moved, lateFills }
}

it('shows every idea of the lesson, in under 16 seconds of market', () => {
  const { texts, seconds, mids, stocks, euros, moved, lateFills } = follow(constant('LESSON_SEED'))
  expect(texts).toHaveLength(LESSON_STEPS)
  expect(texts.every(Boolean)).toBe(true)
  expect(texts.at(-1)).toMatch(/centimes/)
  expect(seconds.at(-1)).toBeLessThan(16)
  // Closed at first, no jump before the card about jumps, a stock that really
  // empties, and a player who obeys ends up ahead.
  expect(Math.max(...mids.slice(0, 4)) - Math.min(...mids.slice(0, 4))).toBeLessThan(10)
  expect(stocks[0]).toBe(0)
  expect(stocks[2]).toBeGreaterThanOrEqual(3)
  expect(stocks[3]).toBeLessThanOrEqual(2)
  expect((euros[3] ?? 0) - (euros[4] ?? 0)).toBeLessThan(5)
  expect(moved).toBeGreaterThan(15)
  expect(lateFills).toBeLessThanOrEqual(1)
  expect(euros.at(-1)).toBeGreaterThan(10)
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

it('brings the prices back once the stock they were clearing is gone', () => {
  expect(cleared(3, 0, -4)).toBe(true)
  expect(cleared(-2, 1, 6)).toBe(true)
  expect(cleared(3, 1, -4)).toBe(false) // not empty yet
  expect(cleared(0, -1, -4)).toBe(false) // the player chose to lean from nothing
  expect(cleared(3, 0, 4)).toBe(false) // was not clearing
})
