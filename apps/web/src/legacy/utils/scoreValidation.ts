// src/legacy/utils/scoreValidation.ts
// The single-game rules the score editor checks before it writes.
// The server owns the same table in `modules/session/scoring.nim`
// (`setVerdict`): equal scores, range, and the format's points/cap/win-by.
// This file mirrors only the two rules the v1 editor can break on its own; the
// table both sides must agree on is `./__tests__/scoreValidation.test.ts`
// against `modules/session/tests/scoring_test.nim`.
import { SCORE_CEILING } from '@majadu/scoreboard-ui'
import { t } from '../../i18n'

export function validateScore(a: number, b: number): string | null {
  if (a === b) return t('legacy.score.equal')
  if (a < 0 || b < 0) return t('legacy.score.negative')
  if (a > SCORE_CEILING || b > SCORE_CEILING) return t('legacy.score.range', { max: SCORE_CEILING })
  return null
}
