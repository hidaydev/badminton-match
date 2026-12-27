import { memo } from 'react'
import type { ScoreboardSideProps } from './types'

const SIDE_BACKGROUND = {
  red: '#b92b27',
  blue: '#1d4ed8',
} as const

const MINUS_POSITION = {
  red: 'right-[calc(1rem+env(safe-area-inset-right))]',
  blue: 'left-[calc(1rem+env(safe-area-inset-left))]',
} as const

export const ScoreboardSide = memo(function ScoreboardSide({
  side,
  labels,
  score,
  displayName,
  editValue,
  isEditing,
  isPop,
  isOverlay,
  orientation = 'landscape',
  safeTop = false,
  safeBottom = false,
  isServing = false,
  isGamePoint = false,
  readOnly = false,
  onScore,
  onMinus,
  onNameChange,
  onStartEditing,
  onStopEditing,
}: ScoreboardSideProps) {
  const isPortrait = orientation === 'portrait'
  const minusPos = isPortrait ? 'right-4' : MINUS_POSITION[side]
  const landscapeSafePadding = isPortrait
    ? ''
    : side === 'red'
      ? ' pl-[env(safe-area-inset-left)]'
      : ' pr-[env(safe-area-inset-right)]'
  const gamePointTop = isPortrait && safeTop
    ? 'top-[calc(0.5rem+env(safe-area-inset-top))]'
    : 'top-2'
  const gamePointSide = isPortrait
    ? 'right-4'
    : side === 'red'
      ? 'left-[calc(1rem+env(safe-area-inset-left))]'
      : 'right-[calc(1rem+env(safe-area-inset-right))]'
  // The game-point badge sits 1rem in from its outer edge and is about 2.1rem
  // wide. A game-point half reserves 3.5rem on both sides, so the name stays
  // centred and a long name truncates before it reaches the badge.
  const headerHorizontalPadding = isPortrait
    ? (isGamePoint ? 'px-14' : 'px-4')
    : side === 'red'
      ? (isGamePoint
        ? 'pl-[calc(3.5rem+env(safe-area-inset-left))] pr-14'
        : 'pl-[calc(1rem+env(safe-area-inset-left))] pr-4')
      : (isGamePoint
        ? 'pl-14 pr-[calc(3.5rem+env(safe-area-inset-right))]'
        : 'pl-4 pr-[calc(1rem+env(safe-area-inset-right))]')

  return (
    <div
      className={`flex-1 flex flex-col items-center justify-center relative min-h-0${landscapeSafePadding}${safeBottom ? ' pb-[env(safe-area-inset-bottom)]' : ''}`}
      style={{ background: SIDE_BACKGROUND[side] }}
    >
      {/* Player name + serving / game-point cues (kept outside score button) */}
      <div className={`absolute top-0 left-0 right-0 flex items-center justify-center gap-2 ${safeTop ? 'pt-[calc(0.5rem+env(safe-area-inset-top))]' : 'pt-2'} ${headerHorizontalPadding} pointer-events-none`}>
        {isServing && (
          <>
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full bg-white shrink-0"
            />
            <span className="sr-only">{labels.serving}</span>
          </>
        )}
        {isOverlay ? (
          <span
            className="uppercase font-bold text-white min-w-0 max-w-full truncate px-4 py-1 rounded-full pointer-events-none"
            style={{ background: 'rgba(0,0,0,0.25)', fontSize: 'clamp(0.75rem,2.2vmax,1rem)', letterSpacing: '0.12em' }}
          >
            {displayName}
          </span>
        ) : isEditing ? (
          <input
            autoFocus
            placeholder={labels.placeholder}
            value={editValue}
            onChange={e => onNameChange(e.target.value)}
            onBlur={onStopEditing}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') onStopEditing() }}
            className="pointer-events-auto bg-transparent text-center text-white font-bold uppercase border-b border-white/30 focus-visible:border-white focus-ring w-36 min-h-11"
            style={{ fontSize: 'clamp(0.7rem,2vmax,1rem)', letterSpacing: '0.18em' }}
            aria-label={labels.teamName}
          />
        ) : readOnly ? (
          <span
            className="pointer-events-auto inline-flex items-center justify-center min-h-11 uppercase font-bold border-b border-transparent transition-colors min-w-0 max-w-full truncate text-white cursor-default"
            style={{ fontSize: 'clamp(0.7rem,2vmax,1rem)', letterSpacing: '0.18em' }}
          >
            {displayName}
          </span>
        ) : (
          <button
            type="button"
            onClick={onStartEditing}
            className="pointer-events-auto inline-flex items-center justify-center min-h-11 min-w-11 px-2 uppercase font-bold border-b border-transparent transition-colors text-center max-w-full truncate focus-ring cursor-text hover:border-white/25 text-white"
            style={{ fontSize: 'clamp(0.7rem,2vmax,1rem)', letterSpacing: '0.18em' }}
          >
            {/* truncate on the flex button itself does not ellipsize its bare text
                child; the block span is what takes the ellipsis. */}
            <span className="block truncate">{displayName}</span>
          </button>
        )}
      </div>

      {/* Game point sits in the outer top corner, outside the name row, so a
          long name keeps its centre and the badge never shifts it. The corner
          mirrors the safe-area padding the header uses for each half. */}
      {isGamePoint && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute ${gamePointTop} ${gamePointSide} rounded-lg bg-black/40 border border-white/35 px-2 py-1 text-xs font-mono font-bold uppercase leading-none tracking-wider text-white`}
        >
          GP
        </span>
      )}

      {/* Score face. This is a real button rather than a role="button" wrapper:
          it is the only control that adds a point, so keydown from the name
          field and the minus button can never reach it. */}
      <button
        type="button"
        onClick={onScore}
        disabled={readOnly}
        aria-label={labels.score(displayName, score, isGamePoint)}
        className={`score-face w-full flex-1 flex flex-col items-center justify-center duration-75 ${readOnly ? 'cursor-default' : 'cursor-pointer active:brightness-125'}`}
        style={{ transitionProperty: 'filter' }}
      >
        <span
          aria-hidden="true"
          className="text-white font-black font-mono tabular-nums leading-none pointer-events-none tracking-tight"
          style={{
            fontSize: isPortrait ? 'clamp(5.25rem, 15dvh, 9.5rem)' : 'clamp(6rem, 22vmax, 13rem)',
            transform: isPop ? 'scale(1.06)' : 'scale(1)',
            transition: 'transform 0.1s cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {score}
        </span>
        {!readOnly && (
          <span
            aria-hidden="true"
            className="text-white tracking-wide mt-2.5 pointer-events-none"
            style={{ fontSize: 'clamp(0.6875rem,1.2vmax,0.75rem)' }}
          >
            {/* The leading space is structural: axe joins adjacent text nodes
                without a separator, so without it the visible text reads
                "0tap to score" and no longer appears inside the label. */}
            {' '}{labels.tapToScore}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={onMinus}
        disabled={readOnly}
        className={`absolute ${minusPos} top-1/2 -translate-y-1/2 w-11 h-11 rounded-full flex items-center justify-center text-xl font-bold text-white/90 transition-colors ${readOnly ? 'cursor-default' : 'cursor-pointer active:bg-black/40'}`}
        style={{ background: 'rgba(0,0,0,0.24)', border: '1px solid rgba(255,255,255,0.18)' }}
        aria-label={labels.decrease}
      >
        −
      </button>
    </div>
  )
})
