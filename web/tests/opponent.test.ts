import { expect, it } from 'vitest'
import { afterGame, beats, isOpen, readLadder } from '../src/opponent'

it('opens the opponents one after the other', () => {
  const start = readLadder(null)
  expect(start).toEqual({ beaten: 0, chosen: 'slow' })
  expect([isOpen(start, 'slow'), isOpen(start, 'rival')]).toEqual([true, false])
  const one = afterGame(start, 'slow', true)
  expect(one.opened).toBe('rival')
  expect(afterGame(one.ladder, 'slow', true).opened).toBe(null) // beaten again: nothing new
  expect(afterGame(one.ladder, 'rival', false).ladder.beaten).toBe(1)
  expect(afterGame(start, 'master', true).ladder.beaten).toBe(0) // on a challenge link, all three can be met
  const all = afterGame(afterGame(one.ladder, 'rival', true).ladder, 'master', true)
  expect(all).toMatchObject({ ladder: { beaten: 3 }, opened: null })
  expect(readLadder('3').chosen).toBe('master')
  expect(readLadder('nonsense').beaten).toBe(0)
})

it('asks for more than zero and more than the robot, as shown on screen', () => {
  expect(beats(12, 11)).toBe(true)
  expect(beats(-5, -40)).toBe(false)
  expect(beats(11.4, 11)).toBe(false) // both read +11 €
})
