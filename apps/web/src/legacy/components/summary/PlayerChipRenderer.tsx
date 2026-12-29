import AnnotatedPlayerName from '../AnnotatedPlayerName'
import { t } from '@/i18n'
import type { SwapTarget } from '../../utils/swap'
import { HIGHLIGHTED_PLAYERS, TEAM_HIGHLIGHTS, TEAM_HIGHLIGHT_ENABLED } from '../../config/teamHighlights'

export type PlayerChipMode = 'idle' | 'swap' | 'absent' | 'skip' | 'replace' | 'slotSwap' | 'teamSwap' | 'change'

interface PlayerChipRendererProps {
  /** Display name of the player */
  playerName: string
  /** Which team this player belongs to */
  team: 'A' | 'B'
  /** Position within the team (0 or 1) */
  position: 0 | 1
  /** Current modal mode */
  mode: PlayerChipMode
  /** Whether the game is already played */
  done: boolean
  /** Pending swap target (if any) */
  pendingSwap: { t1: SwapTarget; t2: SwapTarget } | null
  /** Whether this specific chip is selected for swap */
  isSelected: boolean
  /** Whether this player is absent */
  isAbsent: boolean
  /** Whether this game has a saved score (blocks change mode) */
  hasScore: boolean
  /** Current replace target (for highlighting) */
  replaceTarget: string | null
  /** Current change target (for highlighting) */
  changeTarget: SwapTarget | null
  /** Callbacks */
  onChipClick: (target: SwapTarget) => void
  onReplaceToggle: (playerId: string) => void
  onChangeSelect: (target: SwapTarget) => void
  /** Slot and court for constructing targets */
  slot: number
  court: number
  /** Player ID */
  playerId: string
  /** Back-to-back run length for this chip's game slot (e.g. 2 when this game is part of a 2-in-a-row) — shown in idle mode only */
  backToBackRun?: number
  /** Winner/loser emphasis when the match has a saved score. */
  outcome?: 'win' | 'lose' | null
  /** Alignment side: Team A left-aligned, Team B right-aligned. */
  align?: 'left' | 'right'
  /** Whether this specific player is currently highlighted by the quick-find picker. */
  isHighlighted?: boolean
  /**
   * Clamp this name on its own.
   */
  clip?: boolean
}

/**
 * Renders a player chip with mode-specific styling and behavior.
 */
export default function PlayerChipRenderer({
  playerName,
  team,
  position,
  mode,
  done,
  pendingSwap,
  isSelected,
  isAbsent,
  isSkipped,
  hasScore,
  replaceTarget,
  changeTarget,
  onChipClick,
  onReplaceToggle,
  onChangeSelect,
  onSkipToggle,
  slot,
  court,
  playerId,
  backToBackRun,
  outcome = null,
  align = 'left',
  isHighlighted = false,
  clip = true,
}: PlayerChipRendererProps & { isSkipped?: boolean; onSkipToggle?: (gameKey: string, playerId: string) => void }) {
  const target: SwapTarget = { slot, court, playerId, team, index: position }
  const gameKey = `${slot}-${court}`

  // Skip mode — warning clickable button per-game
  if (mode === 'skip') {
    return (
      <button
        type="button"
        onClick={() => onSkipToggle?.(gameKey, playerId)}
        aria-pressed={isSkipped}
        className={`inline-flex items-center max-w-full min-w-0 break-words text-xs font-medium min-h-11 px-2.5 py-1 rounded-lg border transition-colors focus-ring ${
          isSkipped
            ? 'bg-warning/15 border-warning text-warning line-through decoration-warning'
            : isAbsent
              ? 'bg-surface border-border-subtle text-fg-dim line-through opacity-60'
              : 'bg-elevated border-border text-fg hover:border-warning hover:text-warning'
        }`}
        title={isSkipped ? t('summary.skip.undo') : t('summary.skip.do')}
      >
        <AnnotatedPlayerName name={playerName} className="min-w-0 break-words" />
        {isSkipped && <span className="ml-1 shrink-0" aria-hidden="true">⊘</span>}
      </button>
    )
  }

  // Replace mode — accent clickable button
  if (mode === 'replace') {
    const isActive = replaceTarget === playerId
    return (
      <button
        type="button"
        aria-pressed={isActive}
        onClick={() => onReplaceToggle(playerId)}
        className={`inline-flex items-center max-w-full min-w-0 break-words text-xs font-medium min-h-11 px-2.5 py-1 rounded-lg border transition-colors focus-ring ${
          isActive
            ? 'bg-accent/15 border-accent text-accent font-semibold'
            : 'bg-elevated border-border text-fg hover:border-accent/60 hover:text-accent'
        }`}
      >
        <AnnotatedPlayerName name={playerName} className="min-w-0 break-words" />
      </button>
    )
  }

  // Change mode — accent clickable button (disabled if game has score)
  if (mode === 'change') {
    const changeTargetForChip: SwapTarget = { slot, court, team, index: position, playerId }
    const isActive =
      changeTarget?.slot === slot &&
      changeTarget?.court === court &&
      changeTarget?.team === team &&
      changeTarget?.index === position
    return (
      <button
        type="button"
        disabled={hasScore}
        aria-pressed={isActive}
        onClick={() => {
          if (hasScore) return
          onChangeSelect(changeTargetForChip)
        }}
        className={`inline-flex items-center max-w-full min-w-0 break-words text-xs font-medium min-h-11 px-2.5 py-1 rounded-lg border transition-colors focus-ring disabled-dim disabled:cursor-not-allowed ${
          isActive
            ? 'bg-accent/15 border-accent text-accent font-semibold'
            : 'bg-elevated border-border text-fg hover:border-accent/60 hover:text-accent'
        }`}
      >
        <AnnotatedPlayerName name={playerName} className="min-w-0 break-words" />
      </button>
    )
  }

  // Swap mode — no pending swap yet — accent clickable button
  if (mode === 'swap' && !done && !pendingSwap) {
    return (
      <button
        type="button"
        aria-pressed={isSelected}
        onClick={() => onChipClick(target)}
        className={`inline-flex items-center max-w-full min-w-0 break-words text-xs font-medium min-h-11 px-2.5 py-1 rounded-lg border transition-colors focus-ring ${
          isSelected
            ? 'bg-accent/15 border-accent text-accent font-semibold'
            : 'bg-elevated border-border text-fg hover:border-accent/60 hover:text-accent'
        }`}
      >
        <AnnotatedPlayerName name={playerName} className="min-w-0 break-words" />
      </button>
    )
  }

  // Swap mode — pending swap exists — accent selected / absent / plain span
  if (mode === 'swap' && !done && pendingSwap) {
    return (
      <span
        className={`inline-flex items-center max-w-full min-w-0 break-words text-xs font-medium min-h-11 px-2.5 py-1 rounded-lg border ${
          isSelected
            ? 'bg-accent/15 border-accent text-accent font-semibold'
            : isAbsent
              ? 'border-transparent text-fg-dim line-through'
              : 'border-transparent text-fg'
        }`}
      >
        <AnnotatedPlayerName name={playerName} className="min-w-0 break-words" />
      </span>
    )
  }

  // Idle / default — v4.1 Apple Sports emphasis: winner bright, loser soft dim,
  // highlighted player in accent gold, SKIP pill for per-game skip, strikethrough ONLY for full-session absent.
  const showSkippedIdle = !!isSkipped
  const teamKey = TEAM_HIGHLIGHT_ENABLED ? HIGHLIGHTED_PLAYERS[playerName] : undefined
  const teamTheme = teamKey && !done && !isAbsent && !showSkippedIdle ? TEAM_HIGHLIGHTS[teamKey] : null

  const chipWidth = clip ? 'max-w-full' : ''
  const leaf = clip ? 'min-w-0 break-words leading-tight' : 'whitespace-nowrap'
  const shape = 'inline-flex items-center gap-1'

  const idleTone = isAbsent
    ? 'text-fg-dim line-through'
    : showSkippedIdle
      ? 'text-fg-dim'
      : isHighlighted
        ? 'text-accent font-semibold'
        : outcome === 'win'
          ? 'text-fg font-semibold'
          : outcome === 'lose'
            ? 'text-fg-dim font-normal'
            : done
              ? 'text-fg-dim font-medium'
              : 'text-fg font-medium'

  const skipTag = showSkippedIdle ? (
    <span className="shrink-0 rounded-lg px-1 py-0.5 text-2xs font-mono font-bold bg-warning/15 text-warning leading-none">
      ⊘
      <span className="sr-only">{t('summary.skip.idle')}</span>
    </span>
  ) : null

  const b2bBadge = backToBackRun && !showSkippedIdle && !isAbsent ? (
    <span
      className="relative shrink-0 rounded px-1 py-0.5 text-2xs font-mono font-bold tabular-nums leading-none bg-warning/15 border border-warning/30 text-warning"
      title={`Back-to-back (${backToBackRun}×)`}
    >
      <span aria-hidden="true">{backToBackRun}×</span>
      <span className="sr-only">{`${t('wizard.generate.backToBack')} ${backToBackRun}×`}</span>
    </span>
  ) : null

  return (
    <span
      className={`${shape} min-w-0 ${chipWidth} text-xs leading-snug ${align === 'right' ? 'justify-end' : 'justify-start'} ${idleTone}`}
      style={teamTheme ? { position: 'relative', overflow: 'visible' } : undefined}
      title={showSkippedIdle ? t('summary.skip.idle') : undefined}
    >
      {teamTheme && (
        <img
          src={teamTheme.logo}
          alt=""
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: teamKey === 'Green Grove' ? 46 : 34,
            height: teamKey === 'Green Grove' ? 46 : 34,
            maxWidth: 'none',
            objectFit: 'contain',
            opacity: 0.3,
            pointerEvents: 'none',
          }}
        />
      )}
      {align === 'right' && b2bBadge}
      {align === 'right' && skipTag}
      {teamTheme ? (
        <span className={leaf} style={{ position: 'relative' }}>
          <AnnotatedPlayerName name={playerName} className={leaf} />
        </span>
      ) : (
        <AnnotatedPlayerName name={playerName} className={leaf} />
      )}
      {align === 'left' && skipTag}
      {align === 'left' && b2bBadge}
    </span>
  )
}
