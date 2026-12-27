/**
 * The app palette as data, for the surfaces that cannot read CSS custom
 * properties: the canvas export, the achievement medals and the scoreboard
 * footer. `index.css` declares the same values in `@theme`; this module is the
 * one TS file allowed to spell them out, so a brand colour changes in one place
 * per medium instead of four.
 */
export const PALETTE = {
  ground: '#090b0f',
  surface: '#11141a',
  elevated: '#181c24',
  border: '#2a313e',
  borderSubtle: '#1d222c',
  fg: '#f3f5f8',
  fgDim: '#8a929e',
  accent: '#e3b341',
  accentAlt: '#6d9dc8',
  success: '#3fb984',
  error: '#e06c68',
  warning: '#e5a04b',
  info: '#5b8fbd',
  /** Named intentional extension for team highlights, not part of the UI scale. */
  teamGreen: '#2ea865',
  teamGreenShimmer: '#6ddfa0',
  teamBlue: '#2e8fd4',
  teamBlueShimmer: '#7ec6f0',
  silver: '#c8cdd3',
  white: '#ffffff',
  black: '#000000',
  darkText: '#111111',
} as const
