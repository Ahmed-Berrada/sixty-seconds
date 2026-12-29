import { LEVELS, type Level } from './game'

// Three opponents, one after the other: beating one opens the next.
export interface Ladder { beaten: number; chosen: Level }

export function readLadder(saved: string | null): Ladder {
  const beaten = Math.max(0, Math.min(LEVELS.length, Math.floor(Number(saved)) || 0))
  return { beaten, chosen: LEVELS[Math.min(beaten, LEVELS.length - 1)] ?? 'slow' }
}
export const isOpen = (ladder: Ladder, level: Level): boolean => LEVELS.indexOf(level) <= ladder.beaten
// Beating a robot means finishing ahead of it and above zero, in whole euros as shown.
export const beats = (mine: number, theirs: number): boolean => Math.round(mine) > 0 && Math.round(mine) > Math.round(theirs)

export function afterGame(ladder: Ladder, level: Level, won: boolean): { ladder: Ladder; opened: Level | null } {
  const at = LEVELS.indexOf(level)
  if (!won || at !== ladder.beaten) return { ladder, opened: null }
  return { ladder: { ...ladder, beaten: at + 1 }, opened: LEVELS[at + 1] ?? null }
}
