// src/legacy/utils/recap/recapView.ts
// Pure formatting for the personal year recap. The card and the sheet both read
// these, so a rate or a visibility rule is decided once and tested here.
import type { PlayerRecap } from '../../queries/endpoints'

/** Whole-number win rate, or null when there are no games to rate. */
export function winRatePercent(wins: number, games: number): number | null {
  if (games <= 0) return null
  return Math.round((wins / games) * 100)
}

/**
 * A recap is worth showing once the player has at least one session in the
 * year. A year with no sessions would be an empty card, so it is not offered.
 */
export function recapHasActivity(recap: PlayerRecap | null | undefined): recap is PlayerRecap {
  return recap != null && recap.sessions > 0
}

/** The card shows the tournament block only when the player played one. */
export function recapHasTournaments(recap: PlayerRecap): boolean {
  return recap.tournaments > 0
}
