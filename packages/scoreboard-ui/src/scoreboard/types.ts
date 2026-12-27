import type { MouseEvent } from 'react'

export interface SideLabels {
  /** Shown when the team has no stored name. */
  displayName: string
  /** Placeholder of the name input. */
  placeholder: string
  teamName: string
  decrease: string
  tapToScore: string
  /** Announced next to the team name while this side is serving. */
  serving: string
  /** Name of the score button. `gamePoint` is true while this side is on game point. */
  score: (displayName: string, score: number, gamePoint?: boolean) => string
}

/**
 * Every string the scoreboard renders. The package owns no translation
 * singleton: each app passes its own labels through this one object.
 */
export interface ScoreboardLabels {
  red: SideLabels
  blue: SideLabels
  reset: string
  swap: string
  exportMatch: string
  fullscreenEnter: string
  fullscreenExit: string
  close: string
  home: string
  save: string
  saving: string
  discardPrompt: string
  discard: string
  keepScoring: string
}

export interface ScoreboardSideProps {
  side: 'red' | 'blue'
  labels: SideLabels
  score: number
  displayName: string
  editValue: string
  isEditing: boolean
  isPop: boolean
  isOverlay: boolean
  /** Portrait stacks halves vertically; landscape places them side by side. */
  orientation?: 'portrait' | 'landscape'
  /** Add top safe-area inset clearance on the header strip (portrait top half). */
  safeTop?: boolean
  /** Add bottom safe-area inset clearance on the half (portrait bottom half). */
  safeBottom?: boolean
  /** Show a subtle serving dot next to the team name. */
  isServing?: boolean
  /** Highlight when this side is on game point. */
  isGamePoint?: boolean
  /** Another document owns the score; input is ignored and announced. */
  readOnly?: boolean
  onScore: () => void
  onMinus: (e: MouseEvent) => void
  onNameChange: (value: string) => void
  onStartEditing: () => void
  onStopEditing: () => void
}

export interface OverlayFooterState {
  pendingClose: boolean
  isSaving: boolean
  onClose: () => void
  onSave: () => void
  onDiscard: () => void
  onKeepScoring: () => void
}
