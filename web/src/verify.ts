// A worker: plays the games g++ played, and compares every fingerprint.
import createEngine from './engine/engine.js'
import wasmUrl from './engine/engine.wasm?url'
import type { RawEngine } from './game'
import { playPrint, readPrints } from './prints'

export interface Progress { done: number; all: number; same: boolean[]; ms: number }
const BATCH = 8

const scope = self as unknown as { onmessage: ((e: MessageEvent<string>) => void) | null; postMessage(p: Progress | null): void }
async function check(text: string): Promise<void> {
  const raw = (await createEngine({ locateFile: () => wasmUrl })) as unknown as RawEngine
  const games = readPrints(text)
  const same: boolean[] = []
  let ms = 0
  while (same.length < games.length) {
    const from = performance.now()
    for (const g of games.slice(same.length, same.length + BATCH)) same.push(playPrint(raw, g.seed, g.robot) === g.print)
    ms += performance.now() - from
    scope.postMessage({ done: same.length, all: games.length, same, ms })
  }
}
// null: the engine could not start here. A rejected promise would tell nobody.
scope.onmessage = (e) => { check(e.data).catch(() => scope.postMessage(null)) }
