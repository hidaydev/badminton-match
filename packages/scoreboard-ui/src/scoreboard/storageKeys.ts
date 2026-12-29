/**
 * localStorage keys the scoreboard screens persist the match under. Renaming
 * one drops the value stored by the previous build.
 */
export const SCOREBOARD_STORAGE_KEYS = {
  red: 'score-red',
  blue: 'score-blue',
  redName: 'name-red',
  blueName: 'name-blue',
} as const
