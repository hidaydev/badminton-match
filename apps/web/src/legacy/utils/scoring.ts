// Client mirror of modules/session/scoring.nim. The server stays authoritative;
// this only keeps the editor from offering a set the API will refuse, and it
// must be changed in step with the engine's validation rules.
import type { SessionScoring, SetScore } from '../types'
import { SCORE_CEILING } from '@majadu/scoreboard-ui'
import { t } from '../../i18n'

export interface SetVerdict {
  error: string | null
  set: number // 1-based; 0 means the complaint is about the list
}

export function setsWon(sets: SetScore[]): { a: number; b: number } {
  let a = 0
  let b = 0
  for (const set of sets) {
    if (set.a > set.b) a += 1
    else b += 1
  }
  return { a, b }
}

export function totalPoints(sets: SetScore[]): { a: number; b: number } {
  let a = 0
  let b = 0
  for (const set of sets) {
    a += set.a
    b += set.b
  }
  return { a, b }
}

export function matchComplete(rules: SessionScoring, sets: SetScore[]): boolean {
  const won = setsWon(sets)
  return won.a >= rules.gamesToWin || won.b >= rules.gamesToWin
}

export function winnerOf(rules: SessionScoring, sets: SetScore[]): 'A' | 'B' | null {
  const won = setsWon(sets)
  if (won.a >= rules.gamesToWin) return 'A'
  if (won.b >= rules.gamesToWin) return 'B'
  return null
}

export function validateSet(rules: SessionScoring, set: SetScore, index: number): string | null {
  if (!Number.isInteger(set.a) || !Number.isInteger(set.b)) return t('legacy.score.setWhole', { set: index })
  if (set.a < 0 || set.b < 0) return t('legacy.score.setNegative', { set: index })
  if (set.a > SCORE_CEILING || set.b > SCORE_CEILING) return t('legacy.score.setRange', { set: index, max: SCORE_CEILING })
  if (set.a === set.b) return t('legacy.score.setEqual', { set: index })
  const high = Math.max(set.a, set.b)
  const low = Math.min(set.a, set.b)
  if (high > rules.maxPoints) return t('legacy.score.setAboveCap', { set: index, max: rules.maxPoints })
  if (high < rules.pointsToWin) return t('legacy.score.setMustReach', { set: index, points: rules.pointsToWin })
  if (high === rules.maxPoints) return null
  const need = rules.deuceAt !== null && low >= rules.deuceAt ? rules.winBy : 1
  if (high - low < need) {
    return rules.deuceAt !== null
      ? t('legacy.score.setWinBy', { set: index, margin: rules.winBy, deuce: rules.deuceAt })
      : t('legacy.score.setMargin', { set: index })
  }
  return null
}

export function validateSets(rules: SessionScoring, sets: SetScore[]): SetVerdict {
  if (sets.length > 2 * rules.gamesToWin - 1) {
    return { error: t('legacy.score.tooManySets'), set: 0 }
  }
  let wonA = 0
  let wonB = 0
  for (let index = 0; index < sets.length; index += 1) {
    const single = validateSet(rules, sets[index], index + 1)
    if (single !== null) return { error: single, set: index + 1 }
    if (wonA >= rules.gamesToWin || wonB >= rules.gamesToWin) {
      return { error: t('legacy.score.setAlreadyWon', { set: index + 1 }), set: index + 1 }
    }
    if (sets[index].a > sets[index].b) wonA += 1
    else wonB += 1
  }
  return { error: null, set: 0 }
}

/** A finished match's set line, e.g. `21–18 · 19–21 · 21–17`. Team A first. */
export function describeSets(sets: SetScore[]): string {
  return sets.map((set) => `${set.a}–${set.b}`).join(' · ')
}

/**
 * The same set line seen from one player's side: Team A first when `onTeamA`,
 * Team B first otherwise, so the player's own points always come first.
 */
export function describeSetsFor(sets: SetScore[], onTeamA: boolean): string {
  return sets.map((set) => (onTeamA ? `${set.a}–${set.b}` : `${set.b}–${set.a}`)).join(' · ')
}