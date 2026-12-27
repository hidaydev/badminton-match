import type { ScoreboardLabels } from '@majadu/scoreboard-ui'

// The scoreboard has no i18n layer of its own, so every string it renders
// comes from here and reaches the components as props.
const scoreName = (displayName: string, score: number, gamePoint = false) =>
  gamePoint
    ? `${displayName}, ${score}, game point, tap to score`
    : `${displayName}, ${score}, tap to score`

export const SCOREBOARD_LABELS: ScoreboardLabels = {
  red: {
    displayName: 'RED',
    placeholder: 'RED',
    teamName: 'Red team name',
    decrease: 'Decrease red score',
    tapToScore: 'tap to score',
    serving: 'Serving',
    score: scoreName,
  },
  blue: {
    displayName: 'BLUE',
    placeholder: 'BLUE',
    teamName: 'Blue team name',
    decrease: 'Decrease blue score',
    tapToScore: 'tap to score',
    serving: 'Serving',
    score: scoreName,
  },
  reset: 'Reset scores',
  swap: 'Swap sides',
  exportMatch: 'Export match',
  fullscreenEnter: 'Enter fullscreen',
  fullscreenExit: 'Exit fullscreen',
  close: 'Close',
  home: 'Back to home',
  save: 'Save score',
  saving: 'Saving',
  discardPrompt: 'Discard score?',
  discard: 'Discard',
  keepScoring: 'Keep scoring',
}
