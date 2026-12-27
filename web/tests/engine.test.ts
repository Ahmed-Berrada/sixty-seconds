import { readFileSync } from 'node:fs'
import { beforeAll, expect, it } from 'vitest'
import createEngine from '../src/engine/engine.js'
import { Replay, STEPS, Session, WIDTHS, robotScore, RIVAL, type RawEngine } from '../src/game'

let raw: RawEngine
beforeAll(async () => {
  const wasmBinary = readFileSync(new URL('../src/engine/engine.wasm', import.meta.url))
  raw = (await createEngine({ wasmBinary } as never)) as unknown as RawEngine
})

it('replays a recorded game bit for bit, whatever the pace', () => {
  const live = new Session(raw, 42)
  let turn = 0
  while (!live.state().done) {
    if (turn % 7 === 0) live.quotes(turn % WIDTHS.length, (turn % 13) - 6)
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
  const { spread, adverse, inventory, euros, done } = s.state()
  expect(done).toBe(true)
  expect(spread + adverse + inventory).toBe(euros)
})

it('opens on a minute that is lost standing still and won by reading the crowd', () => {
  const seed = Number(/FIRST_SEED = (\d+)/.exec(readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8'))?.[1])
  expect(robotScore(raw, seed, 'still')).toBeLessThan(-200)
  expect(robotScore(raw, seed, RIVAL)).toBeGreaterThan(20)
  expect(robotScore(raw, seed, 'reader')).toBeGreaterThan(robotScore(raw, seed, RIVAL))
})
