import type { ScoreboardLabels } from '@majadu/scoreboard-ui'

// The scoreboard has no i18n layer of its own, so every string it renders
// comes from here. Components read it directly or receive it as props.
// ErrorBoundary keeps its own literals: it is the last-resort screen.
const scoreName = (displayName: string, score: number, gamePoint = false) =>
  gamePoint
    ? `${displayName}, ${score}, game point, tap to score`
    : `${displayName}, ${score}, tap to score`

export interface InstallLabels {
  /** Dialog name of the install sheet. */
  title: string
  name: string
  logoAlt: string
  iosSubtitle: string
  androidSubtitle: string
  shareTitle: string
  shareHint: string
  addTitle: string
  addHint: string
  addButtonAlt: string
  confirmTitle: string
  confirmHint: string
  oneTapTitle: string
  oneTapOffline: string
  oneTapOnline: string
  installAction: string
  gotIt: string
  notNow: string
}

export interface AppLabels extends ScoreboardLabels {
  pageTitle: string
  install: InstallLabels
  fullscreenUnsupported: string
  /** Prefix; the browser's reason is appended after a colon. */
  fullscreenFailed: string
  storageUnavailable: string
  persistenceAtRisk: string
  exportFailed: string
  exportShared: string
  exportCopied: string
  anotherWindow: string
  offline: string
  updateAvailable: string
  updateReload: string
  updateLater: string
}

export const SCOREBOARD_LABELS: AppLabels = {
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
  fullscreenUnsupported: 'Fullscreen not supported on this browser',
  fullscreenFailed: 'Fullscreen failed',
  pageTitle: 'Scoreboard',
  storageUnavailable: 'Scores are not being saved on this device',
  persistenceAtRisk: 'Scores may be cleared by the browser',
  exportFailed: 'Could not export the match',
  exportShared: 'Match shared',
  exportCopied: 'Match copied to clipboard',
  anotherWindow: 'Another window is keeping score',
  offline: 'Offline, scores stay on this device',
  updateAvailable: 'A new version is available',
  updateReload: 'Reload',
  updateLater: 'Later',
  install: {
    title: 'Install app',
    name: 'Install MAJADU Score',
    logoAlt: 'MAJADU Score',
    iosSubtitle: 'Add to your home screen in a few steps',
    androidSubtitle: 'Get quick access right from your home screen',
    shareTitle: 'Tap the Share button',
    shareHint: "In Safari's toolbar at the bottom",
    addTitle: 'Tap "Add to Home Screen"',
    addHint: 'Scroll down in the share sheet',
    addButtonAlt: 'Add to Home Screen button',
    confirmTitle: 'Tap "Add" to confirm',
    confirmHint: 'The app will appear on your home screen',
    oneTapTitle: 'One tap to install',
    oneTapOffline: 'Works offline · Fast · No app store needed',
    oneTapOnline: 'Fast · No app store needed',
    installAction: 'Install App',
    gotIt: 'Got it',
    notNow: 'Not now',
  },
}
