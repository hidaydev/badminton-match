import type { ReactNode } from 'react'
import type { ScoreboardLabels } from './types'

export interface ScoreboardControlsProps {
  labels: ScoreboardLabels
  isFullscreen: boolean
  onReset: () => void
  onSwap: () => void
  onToggleFullscreen: () => void
  /** Extra control rendered between swap and fullscreen. */
  extra?: ReactNode
  /** Tailwind classes for button sizing. Defaults to the 44px overlay layout. */
  buttonClassName?: string
}

const baseBtnClass = 'rounded-xl text-white/90 cursor-pointer hover:bg-white/10 active:bg-white/15 transition-colors pointer-events-auto'
const baseBtnStyle = { background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)' } as const

function StrokeIcon({ d }: { d: string }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

export function ScoreboardControls({
  labels,
  isFullscreen,
  onReset,
  onSwap,
  onToggleFullscreen,
  extra,
  buttonClassName = 'px-3 min-w-11 h-11 flex items-center justify-center',
}: ScoreboardControlsProps) {
  const cls = `${buttonClassName} ${baseBtnClass}`

  return (
    <>
      <button
        type="button"
        onClick={onReset}
        className={cls}
        style={baseBtnStyle}
        aria-label={labels.reset}
      >
        <StrokeIcon d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />
      </button>
      <button
        type="button"
        onClick={onSwap}
        className={cls}
        style={baseBtnStyle}
        aria-label={labels.swap}
      >
        <StrokeIcon d="M7 16V4m0 0L3 8m4-4 4 4M17 8v12m0 0 4-4m-4 4-4-4" />
      </button>
      {extra}
      <button
        type="button"
        onClick={onToggleFullscreen}
        className={cls}
        style={baseBtnStyle}
        aria-label={isFullscreen ? labels.fullscreenExit : labels.fullscreenEnter}
      >
        {isFullscreen ? (
          <StrokeIcon d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
        ) : (
          <StrokeIcon d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
        )}
      </button>
    </>
  )
}
