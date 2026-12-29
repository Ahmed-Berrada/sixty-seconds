import { readFileSync } from 'node:fs'
import { beforeAll, expect, it } from 'vitest'
import createEngine from '../src/engine/engine.js'
import { BUTTONS, EXIT_COST, LEVELS, Replay, STEPS, Session, robotScore, type RawEngine } from '../src/game'

let raw: RawEngine
beforeAll(async () => {
  const wasmBinary = readFileSync(new URL('../src/engine/engine.wasm', import.meta.url))
  raw = (await createEngine({ wasmBinary } as never)) as unknown as RawEngine
})

it('replays a recorded game bit for bit, whatever the pace', () => {
  const live = new Session(raw, 42)
  let turn = 0
  while (!live.state().done) {
    if (turn % 7 === 0) live.press(BUTTONS[(turn / 7) % BUTTONS.length] ?? 'normal')
    live.step(5)
    turn++
  }
  for (const pace of [5, 37, STEPS]) {
    const again = new Replay(new Session(raw, 42), live.moves)
    while (!again.session.state().done) again.advance(pace)
    expect(again.session.state()).toEqual(live.state())
  }
})

it('gives parts that make the total', () => {
  const s = new Session(raw, 9)
  s.step(STEPS)
  const { spread, adverse, inventory, exits, euros, done } = s.state()
  expect(done).toBe(true)
  expect(spread + adverse + inventory + exits).toBe(euros)
})

it('opens on a minute lost standing still, and won a little more by each opponent', () => {
  const seed = Number(/FIRST_SEED = (\d+)/.exec(readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8'))?.[1])
  expect(robotScore(raw, seed, 'still')).toBeLessThan(-80)
  const [slow, rival, master] = LEVELS.map((name) => robotScore(raw, seed, name)) as [number, number, number]
  expect(slow).toBeGreaterThan(0)
  expect(slow).toBeLessThan(40) // the first opponent can be beaten by a beginner
  expect(rival).toBeGreaterThan(slow)
  expect(master).toBeGreaterThan(rival)
})

it('empties at once, for the announced price, and records nothing useless', () => {
  const s = new Session(raw, 7)
  s.press('empty') // nothing to empty
  s.press('normal') // already on
  expect(s.moves).toEqual([])
  while (Math.abs(s.state().position) < 3) s.step(5)
  const held = Math.abs(s.state().position)
  s.press('far')
  s.press('empty')
  s.step(1)
  expect(s.state()).toMatchObject({ position: 0, distance: 'far', exits: -held * EXIT_COST })
  expect(s.moves).toHaveLength(2)
})
