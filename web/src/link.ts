// A challenge link holds the rules version, the seed and the score. The score is
// only what the sender says: there is no server to check it.
export interface Challenge { seed: number; score: number }

export function challengeUrl(here: string, rules: number, seed: number, score: number): string {
  const url = new URL(here)
  url.search = new URLSearchParams({ v: String(rules), m: seed.toString(36), s: String(Math.round(score)) }).toString()
  url.hash = ''
  return url.toString()
}

export function readChallenge(search: string, rules: number): Challenge | null {
  const q = new URLSearchParams(search)
  const seed = q.get('m') ?? ''
  const score = q.get('s') ?? ''
  if (q.get('v') !== String(rules) || !/^[0-9a-z]{1,7}$/.test(seed) || !/^-?\d{1,5}$/.test(score)) return null
  const n = parseInt(seed, 36)
  return n > 0 && n <= 0xffffffff ? { seed: n, score: Number(score) } : null
}
