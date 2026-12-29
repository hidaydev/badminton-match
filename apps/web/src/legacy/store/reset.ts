import type { ScheduleSlot, GameKey, GameScore } from '../types'

/**
 * Derived generator fields that must reset whenever the generator input
 * changes. Spread this in so the same literal is not copied into several
 * places. Site-specific fields (e.g. absentPlayers, fixMatches,
 * cloudSessionId) are still added by hand at each site.
 */
export const RESET_GENERATED = {
  schedule: [] as ScheduleSlot[],
  lastResult: null,
  playedGames: [] as string[],
  gameScores: {} as Record<GameKey, GameScore>,
}
