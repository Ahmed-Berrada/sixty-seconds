import { STEPS, type RawEngine } from './game'

// One line per game played by g++ in CI: seed, robot, fingerprint, result.
export interface Print { seed: number; robot: number; print: string }

export function readPrints(text: string): Print[] {
  // A host may answer a missing file with a web page.
  if (!/^\d+ \d+ [0-9a-f]{16} /.test(text)) throw new Error('not a list of games')
  return text.trim().split('\n').map((line) => {
    const [seed = '', robot = '', print = ''] = line.split(' ')
    return { seed: Number(seed), robot: Number(robot), print }
  })
}

export function playPrint(raw: RawEngine, seed: number, robot: number): string {
  const s = raw._session_new(seed, robot)
  raw._session_step(s, STEPS)
  const at = raw._session_state(s) >> 2
  const hex = (i: number) => ((raw.HEAP32[at + i] ?? 0) >>> 0).toString(16).padStart(8, '0')
  const print = hex(15) + hex(14)
  raw._session_free(s)
  return print
}
