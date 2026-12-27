import { t } from '../i18n'
import type { ScoreboardLabels } from '@majadu/scoreboard-ui'

/**
 * The score button's name. The side name, not the team name: the label names
 * which half of the board the button belongs to. On game point the name says so
 * first, so a screen reader announces it before the score.
 */
function scoreName(sideKey: 'scoreboard.side.red' | 'scoreboard.side.blue') {
  return (_displayName: string, score: number, gamePoint = false): string => {
    const label = t('scoreboard.score', { side: t(sideKey), score })
    return gamePoint ? `${t('scoreboard.gamePoint')}, ${label}` : label
  }
}

/**
 * The web scoreboard's labels, resolved from the dictionary once per render.
 * The shared components receive them as props, so they never import `t`.
 */
export function scoreboardLabels(): ScoreboardLabels {
  return {
    red: {
      displayName: t('scoreboard.side.red'),
      placeholder: 'RED',
      teamName: t('scoreboard.teamName', { side: t('scoreboard.side.red') }),
      decrease: t('scoreboard.decrease', { side: t('scoreboard.side.red') }),
      tapToScore: t('scoreboard.tapToScore'),
      serving: t('scoreboard.serving'),
      score: scoreName('scoreboard.side.red'),
    },
    blue: {
      displayName: t('scoreboard.side.blue'),
      placeholder: 'BLUE',
      teamName: t('scoreboard.teamName', { side: t('scoreboard.side.blue') }),
      decrease: t('scoreboard.decrease', { side: t('scoreboard.side.blue') }),
      tapToScore: t('scoreboard.tapToScore'),
      serving: t('scoreboard.serving'),
      score: scoreName('scoreboard.side.blue'),
    },
    reset: t('scoreboard.reset'),
    swap: t('scoreboard.swap'),
    exportMatch: 'Export match',
    fullscreenEnter: t('scoreboard.fullscreenEnter'),
    fullscreenExit: t('scoreboard.fullscreenExit'),
    close: t('scoreboard.close'),
    home: t('scoreboard.home'),
    save: 'Save Score',
    saving: 'Saving…',
    discardPrompt: 'Discard score?',
    discard: 'Discard',
    keepScoring: 'Keep scoring',
  }
}
