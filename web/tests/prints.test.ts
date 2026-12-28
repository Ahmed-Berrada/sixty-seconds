import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import createEngine from '../src/engine/engine.js'
import { ROBOTS, type RawEngine } from '../src/game'
import { playPrint, readPrints } from '../src/prints'

it('finds in WebAssembly every game g++ played', async () => {
  const wasmBinary = readFileSync(new URL('../src/engine/engine.wasm', import.meta.url))
  const raw = (await createEngine({ wasmBinary } as never)) as unknown as RawEngine
  const prints = readPrints(readFileSync(new URL('../public/fingerprints.txt', import.meta.url), 'utf8'))
  expect(prints).toHaveLength(400)
  expect(new Set(prints.map((p) => p.robot)).size).toBe(ROBOTS.length + 2)
  expect(prints.filter((p) => playPrint(raw, p.seed, p.robot) !== p.print)).toEqual([])
})
