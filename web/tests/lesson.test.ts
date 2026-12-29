import { readFileSync } from 'node:fs'
import { beforeAll, expect, it } from 'vitest'
import createEngine from '../src/engine/engine.js'
import { POINT } from '../src/point'
import { STEPS, STEP_MS, Session, crowd, direction, type RawEngine, type Trade } from '../src/game'
import { TEXTS } from '../src/i18n'
import { LESSON_STEPS, Lesson } from '../src/lesson'
import { tell } from '../src/story'

let raw: RawEngine
const constant = (name: string) => Number(new RegExp(`${name} = (\\d+)`).exec(readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8'))?.[1])
beforeAll(async () => {
  const wasmBinary = readFileSync(new URL('../src/engine/engine.wasm', import.meta.url))
  raw = (await createEngine({ wasmBinary } as never)) as unknown as RawEngine
})

it('shows its six ideas in twelve seconds of market, at no cost for whoever obeys', () => {
  const session = new Session(raw, constant('LESSON_SEED'))
  const lesson = new Lesson(String)
  const cards: { text: string; press: string | null; stock: number; euros: number; seconds: number }[] = []
  const seen: Trade[] = []
  while (!session.state().done && cards.length < LESSON_STEPS) {
    session.step(POINT)
    const trades = session.trades()
    seen.push(...trades)
    // No colour before the card that explains it.
    if (cards.length < 2) expect(direction(crowd(seen, session.state().now))).toBe(null)
    if (!lesson.watch(session.state(), trades)) continue
    const card = lesson.card(TEXTS.fr)
    const s = session.state()
    cards.push({ text: card.text, press: card.press, stock: Math.abs(s.position), euros: s.euros, seconds: (s.now * STEP_MS) / 1000 })
    if (card.last) break
    if (card.press) {
      session.press(card.press)
      // As on the page: the press moves the market a little.
      session.step(POINT)
      lesson.observe(session.state(), session.trades())
    }
    lesson.next()
  }
  session.free()
  expect(cards.map((c) => c.press)).toEqual([null, null, 'empty', 'far', 'normal', 'near'])
  expect(cards.every((c) => c.text)).toBe(true)
  expect(cards[1]?.stock).toBeGreaterThanOrEqual(3)
  expect(cards[2]?.stock).toBeGreaterThanOrEqual(3) // something to lose when the crowd turns
  expect(cards[3]?.stock).toBeLessThanOrEqual(1) // the stock really went
  expect(cards[4]?.text).toMatch(/perdu .* centimes/)
  expect((cards[3]?.euros ?? 0) - (cards[4]?.euros ?? 0)).toBeLessThan(5) // the jump cost next to nothing
  expect(cards[4]?.euros).toBeGreaterThan(-45) // the exit is dear, the jump would have been dearer
  expect(cards[5]?.seconds).toBeLessThan(12)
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
    expect(story.until).toBeGreaterThanOrEqual(story.marks.end.step) // the last jump may come with the bell
    if (story.sign) expect(Math.sign(story.sign.buys - story.sign.sells)).toBe(Math.sign(story.move))
    if (story.wider !== null) expect(story.wider).toBeGreaterThan(story.cost)
  }
})
