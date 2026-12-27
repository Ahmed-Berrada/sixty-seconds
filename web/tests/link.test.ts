import { describe, expect, it } from 'vitest'
import { challengeUrl, readChallenge } from '../src/link'

describe('challenge link', () => {
  it('comes back the same', () => {
    for (const seed of [1, 113, 0xffffffff]) {
      const url = new URL(challengeUrl('https://x.test/game/?old=1#a', 1, seed, -47.5))
      expect(readChallenge(url.search, 1)).toEqual({ seed, score: -47 })
      expect(url.pathname).toBe('/game/')
      expect(url.searchParams.has('old')).toBe(false)
    }
  })
  it('refuses another version of the rules and damaged links', () => {
    for (const bad of ['', '?v=2&m=5&s=1', '?v=1&m=&s=1', '?v=1&m=zzzzzzz&s=1', '?v=1&m=5&s=<b>', '?v=1&m=0&s=1', '?v=1&m=5&s=9999999'])
      expect(readChallenge(bad, 1)).toBeNull()
  })
})
