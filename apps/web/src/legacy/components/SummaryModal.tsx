import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { t } from '../../i18n'
import type { GeneratorResult } from '../generator'
import type { Player, GameScore, CourtTime, SessionScoring } from '../types'
import { formatMergedCourtTimes } from '../utils/time'
import { formatLongDate } from '../../utils/day'
import { courtLabel } from '../utils/courtLabel'
import type { SwapTarget, TeamSwapTarget } from '../utils/swap'
import { validateChangeName } from '../utils/swap'
import type { SlotSwapTarget } from '../utils/slotSwap'
import ConfirmBars from './summary/ConfirmBars'
import ActionsMenu from './summary/ActionsMenu'
import ShareLinkPanel from './summary/ShareLinkPanel'
import PlayerStatsPanel from './summary/PlayerStatsPanel'
import ScheduleGrid, { type ScheduleGridScores } from './summary/ScheduleGrid'
import { useGridInteraction } from './summary/useGridInteraction'
import StandingsTab from './summary/StandingsTab'
import { useScoreDraft } from './summary/useScoreDraft'
import { useSummaryEditModes } from './summary/useSummaryEditModes'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { Card } from '../../components/Card'
import { ErrorText } from '../../components/ErrorText'
import { PAGE_COLUMN } from '../../components/Page'
import { Tabs } from '../../components/Tabs'
import { Spinner } from '../../components/Spinner'
import { Input, Select } from '../../components/Field'
import Icon from '../../components/Icon'

/** Read-only data props for SummaryModal */
interface SummaryModalBaseProps {
  result: GeneratorResult
  playerMap: Map<string, Player>
  slotsPerCourt: number[]
  courtNames: string[]
  playedGames: string[]
  gameScores: Record<string, GameScore>
  /** The session's frozen format; absent on a payload from an older build. */
  scoring?: SessionScoring
  title: string
  date: string
  sessionStart: string
  slotMinutes: number
  courtTimes: CourtTime[]
  standalone?: boolean
  locked?: boolean
  /** The viewer may read but not edit (e.g. a community member). */
  readOnly?: boolean
  /** Standings rows open the match sheet; a guest link turns that off. */
  standingsInteractive?: boolean
  absentPlayers?: string[]
  skippedPlayers?: Record<string, string[]>
  /** Cloud id; renders the share-link panel for a host/admin viewer. */
  shareSessionId?: string
}

/**
 * Changes to the session's roster, schedule and lock. A viewer who may not change
 * the session leaves the whole object out, so a read-only view passes nothing here.
 */
interface SummaryEditor {
  onSwapPlayers?: (t1: SwapTarget, t2: SwapTarget) => void
  onSetAbsent?: (nextAbsent: string[]) => void
  onSetGameSkipped?: (key: string, playerIds: string[]) => void | Promise<void>
  onReplacePlayer?: (playerId: string, newName: string) => void | Promise<void>
  onSwapSlots?: (g1: SlotSwapTarget, g2: SlotSwapTarget) => void
  onSwapTeams?: (t1: TeamSwapTarget, t2: TeamSwapTarget) => void
  onChangePlayer?: (target: SwapTarget, newName: string) => void | Promise<void>
  /** Approve and rate the session, or withdraw that approval. */
  onSetLocked?: (locked: boolean) => void | Promise<void>
  lockBusy?: boolean
  onDelete?: () => void
  deleteLoading?: boolean
}

/** Other callback props for SummaryModal (all optional for read-only views) */
interface SummaryModalEditProps {
  onTogglePlayedGame?: (key: string) => void
  onSetGameScore?: (key: string, sets: { a: number; b: number }[]) => void | Promise<void>
  onRefetch?: () => void
  isRefetching?: boolean
  onClose?: () => void
  saving?: boolean
}

type SummaryModalProps = SummaryModalBaseProps & SummaryModalEditProps & { editor?: SummaryEditor }

// Module-scope defaults: fresh literals would change identity every render and
// defeat the downstream memo chain (effectiveAbsent/effectiveSkipped).
const EMPTY_STRING_ARRAY: string[] = []
const EMPTY_SKIPPED_RECORD: Record<string, string[]> = {}
const EMPTY_EDITOR: SummaryEditor = {}

export default function SummaryModal({
  result,
  playerMap,
  slotsPerCourt,
  courtNames,
  playedGames: playedArr,
  gameScores,
  scoring,
  onTogglePlayedGame,
  onSetGameScore,
  onClose,
  title,
  date,
  sessionStart,
  slotMinutes,
  courtTimes,
  saving = false,
  standalone = false,
  absentPlayers = EMPTY_STRING_ARRAY,
  skippedPlayers = EMPTY_SKIPPED_RECORD,
  shareSessionId,
  onRefetch,
  isRefetching = false,
  editor = EMPTY_EDITOR,
  locked = false,
  readOnly = false,
  standingsInteractive = true,
}: SummaryModalProps) {
  const {
    onSwapPlayers,
    onSetAbsent,
    onSetGameSkipped,
    onReplacePlayer,
    onSwapSlots,
    onSwapTeams,
    onChangePlayer,
    onSetLocked,
    lockBusy = false,
    onDelete,
    deleteLoading = false,
  } = editor
  const played = new Set(playedArr)

  const [activeTab, setActiveTab] = useState<'schedule' | 'standings'>('schedule')
  // Escape closes the modal (not in standalone/full-page mode). The Actions
  // menu has its own handler; the stack in useEscapeKey guarantees one Escape
  // closes one thing, so no guard is needed here.
  useEscapeKey(() => {
    onClose?.()
  }, !!onClose && !standalone)

  const score = useScoreDraft(onSetGameScore, scoring)
  const { expandedScore, setExpandedScore, scoreError, setScoreError, draftScores, setDraftScores, updateDraftSet, handleScoreSave, handleClearScore, scoreFailures, retryScore, dismissScoreFailure } = score

  // Mode edit (swap/absent/skip/replace/slotSwap/teamSwap/change) — lihat hook.
  const modes = useSummaryEditModes({
    schedule: result.schedule,
    playerMap,
    absentPlayers,
    skippedPlayers,
    onExitExtra: score.reset,
    onSwapPlayers,
    onSetAbsent,
    onSetGameSkipped,
    onSwapSlots,
    onSwapTeams,
    onChangePlayer,
  })
  const {
    mode,
    actionsOpen,
    setActionsOpen,
    swapSelected,
    swapError,
    pendingSwap,
    absentPending,
    setAbsentPending,
    skipPending,
    replaceTarget,
    replaceName,
    setReplaceName,
    pendingSlotSwap,
    slotSwapError,
    teamSwapSelected,
    pendingTeamSwap,
    teamSwapError,
    changeTarget,
    changeName,
    setChangeName,
    changeError,
    setChangeError,
    pendingChange,
    setPendingChange,
    exitCurrentMode,
    enterSwapMode,
    enterAbsentMode,
    enterSkipMode,
    enterReplaceMode,
    enterSlotSwapMode,
    enterTeamSwapMode,
    enterChangeMode,
    handleChipClick,
    handleTeamClick,
    handleReplaceToggle,
    handleChangeSelect,
    handleDragEnd,
    toggleSkipForGame,
    handleCancelSwap,
    handleConfirmSwap,
    handleCancelSlotSwap,
    handleConfirmSlotSwap,
    handleCancelTeamSwap,
    handleConfirmTeamSwap,
    handleCancelChange,
    handleConfirmChange,
    handleConfirmAbsent,
    handleConfirmSkip,
    effectiveAbsent,
    absentChanged,
    effectiveSkipped,
    skipChanged,
    flatSkippedCount,
  } = modes

  // Stable props for StandingsTab. Without them the useMemo inside it
  // recomputes computeStandings on every render, because arrays and objects
  // always have a new identity.
  const standingsPlayers = useMemo(() => [...playerMap.values()], [playerMap])
  const standingsAbsentIds = useMemo(() => [...effectiveAbsent], [effectiveAbsent])
  const standingsSkipped = useMemo(() => {
    const out: Record<string, string[]> = {}
    for (const [k, s] of Object.entries(effectiveSkipped)) out[k] = [...s]
    return out
  }, [effectiveSkipped])

  const [highlightedPlayerId, setHighlightedPlayerId] = useState<string | null>(null)
  const [onlyHighlighted, setOnlyHighlighted] = useState(false)
  const [selectedRound, setSelectedRound] = useState<number | null>(null)
  const [statsExpanded, setStatsExpanded] = useState(() => standingsPlayers.length <= 12)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [lockConfirm, setLockConfirm] = useState(false)

  const roundCount = useMemo(() => {
    const maxSlots = Math.max(
      Math.max(...slotsPerCourt, 0),
      ...result.schedule.map((g) => g.slot + 1),
    )
    const firstSlot = result.schedule.length === 0
      ? 0
      : result.schedule.reduce((min, g) => Math.min(min, g.slot), maxSlots)
    return Math.max(0, maxSlots - firstSlot)
  }, [slotsPerCourt, result.schedule])
  const dialogRef = useRef<HTMLDivElement>(null)
  // The confirm bars are fixed to the viewport and their height follows the
  // wrapped text, so the scroll area reserves the measured height, not a guess.
  const confirmBarsRef = useRef<HTMLDivElement>(null)
  const [confirmBarsHeight, setConfirmBarsHeight] = useState(0)
  useEffect(() => {
    const bars = confirmBarsRef.current
    if (bars === null || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setConfirmBarsHeight(bars.offsetHeight))
    observer.observe(bars)
    return () => observer.disconnect()
  }, [])
  const panelId = useId()
  const scheduleTabId = `${panelId}-schedule`
  const standingsTabId = `${panelId}-standings`
  type TabId = 'schedule' | 'standings'

  // Modal focus: move focus into the dialog, keep Tab inside it, and hand
  // focus back to the trigger when it closes. Full-page use is left alone.
  useFocusTrap(dialogRef, !standalone)

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    // Keyboard alternative for slot swapping (drag is not the only way in).
    useSensor(KeyboardSensor),
  )

  // The grid takes its edit-mode channel and its score editor as one prop each.
  const gridInteraction = useGridInteraction({
    swapSelected,
    pendingSwap,
    teamSwapSelected,
    pendingTeamSwap,
    replaceTarget,
    changeTarget,
    sensors,
    onChipClick: handleChipClick,
    onTeamClick: handleTeamClick,
    onReplaceToggle: handleReplaceToggle,
    onChangeSelect: handleChangeSelect,
    onDragEnd: handleDragEnd,
  })

  const gridScores: ScheduleGridScores = {
    value: {
      expanded: expandedScore,
      drafts: draftScores,
      error: scoreError,
      failures: scoreFailures,
    },
    onChange: (change) => {
      switch (change.kind) {
        case 'expand':
          setExpandedScore(change.key)
          setScoreError(null)
          setDraftScores((prev) => ({ ...prev, [change.key]: change.draft }))
          break
        case 'collapse':
          setExpandedScore(null)
          setScoreError(null)
          break
        case 'set':
          setScoreError(null)
          updateDraftSet(change.key, change.index, change.side, change.value)
          break
        case 'save':
          handleScoreSave(change.key)
          break
        case 'clear':
          handleClearScore(change.key)
          break
        case 'retry':
          retryScore(change.key)
          break
        case 'dismiss':
          dismissScoreFailure(change.key)
          break
      }
    },
  }

  const totalGames = result.schedule.length
  const playedCount = played.size

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className={
        standalone
          ? 'flex-1 flex flex-col bg-ground overflow-hidden'
          : 'fixed inset-0 z-overlay bg-ground flex flex-col overflow-hidden pt-[env(safe-area-inset-top)]'
      }
      role={standalone ? 'region' : 'dialog'}
      aria-modal={standalone ? undefined : true}
      aria-label={t('summary.title')}
    >
      {/* One toolbar. The session line (overlay title, date, reload) sits above the
          controls in the same bar, so the screen has one sticky header, not two. */}
      <div className="border-b border-border-subtle bg-ground/95 shrink-0">
        {(title || date) && (
          <div className={`${PAGE_COLUMN} flex items-start gap-2 pt-2.5`}>
            <div className="flex-1 min-w-0">
              {title && (
                standalone ? (
                  // The shared page shows the session title in its sticky top bar, so this heading is for assistive tech only.
                  <h1 className="sr-only">{title}</h1>
                ) : (
                  <p className="text-fg font-bold text-lg sm:text-xl leading-tight tracking-tight line-clamp-2">{title}</p>
                )
              )}
              {date && (
                <p className="text-fg-dim text-xs font-mono tabular-nums mt-0.5">
                  {formatLongDate(date)}
                  {courtTimes.length > 0 && (
                    <span className="text-fg-dim"> · {formatMergedCourtTimes(courtTimes)}</span>
                  )}
                </p>
              )}
            </div>
            {onRefetch && (
              <button
                type="button"
                onClick={onRefetch}
                disabled={isRefetching}
                className="p-1.5 rounded-lg text-fg-dim hover:text-fg hover:bg-elevated active:scale-90 transition-[color,transform] disabled-dim-faint shrink-0 hit44 focus-ring"
                aria-label={t('summary.reload')}
                aria-busy={isRefetching}
              >
                {isRefetching ? <Spinner size={16} /> : <Icon name="refresh" size={16} />}
              </button>
            )}
          </div>
        )}
        <div className={`${PAGE_COLUMN} flex flex-wrap items-center justify-between gap-2 py-2.5`}>
          <div className="flex items-center gap-3 min-w-0">
            <Tabs
              items={[
                { id: 'schedule', label: t('summary.tab.schedule') },
                { id: 'standings', label: t('summary.tab.standings') },
              ]}
              value={activeTab}
              onChange={(id) => {
                setActiveTab(id as TabId)
                exitCurrentMode()
              }}
              panelId={panelId}
              label={t('summary.tabs')}
              className="flex gap-1 rounded-xl border border-border-subtle bg-surface p-1"
            />
            {playedCount > 0 && (
              <span className="text-xs font-mono text-fg-dim tabular-nums">
                {t('summary.played', { played: playedCount, total: totalGames })}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 min-w-0">
            {locked && !onSetLocked && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-warning/10 border border-warning/30 text-warning">
                <Icon name="lock" size={12} />
                <span className="sr-only sm:not-sr-only">{t('summary.locked')}</span>
              </span>
            )}
            {/* Finishing is the rating gate, so it is never one careless click. */}
            {onSetLocked && !lockConfirm && (
              <button
                type="button"
                onClick={() => setLockConfirm(true)}
                disabled={lockBusy}
                className={`hit44 text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors disabled-dim ${
                  locked
                    ? 'bg-elevated border-border text-fg-dim hover:text-fg'
                    : 'bg-success/12 border-success/30 text-success hover:bg-success/20'
                }`}
              >
                {locked ? t('summary.reopen') : t('summary.finish')}
              </button>
            )}
            {onSetLocked && lockConfirm && (
              <>
                <span className="text-xs text-fg-dim hidden sm:inline max-w-xs">
                  {locked ? t('summary.reopenConfirm') : t('summary.finishConfirm')}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    setLockConfirm(false)
                    await onSetLocked(!locked)
                  }}
                  disabled={lockBusy}
                  className={`hit44 text-xs font-bold px-3 py-1.5 rounded-lg text-ground transition-[filter] hover:brightness-105 disabled-dim ${
                    locked ? 'bg-warning' : 'bg-success'
                  }`}
                >
                  {lockBusy
                    ? t('summary.saving')
                    : locked
                      ? t('summary.reopenYes')
                      : t('summary.finishYes')}
                </button>
                <button
                  type="button"
                  onClick={() => setLockConfirm(false)}
                  aria-label={t('summary.cancel')}
                  className="inline-flex items-center justify-center text-xs text-fg-dim hover:text-fg px-2 py-1.5 rounded-lg border border-border bg-elevated transition-colors hit44"
                >
                  <Icon name="close" size={14} />
                </button>
              </>
            )}
            {!locked && !readOnly && activeTab === 'schedule' && (onSwapPlayers || onSetAbsent || onSetGameSkipped || onReplacePlayer || onSwapSlots || onSwapTeams) && (
              mode !== 'idle' ? (
                <button
                  type="button"
                  onClick={() => { exitCurrentMode(); setActionsOpen(false) }}
                  aria-label={t('summary.cancel')}
                  className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg bg-elevated border border-border text-fg hover:bg-surface transition-colors hit44"
                >
                  <Icon name="close" size={14} />
                  <span className="hidden sm:inline">{t('summary.cancel')}</span>
                </button>
              ) : (
                <ActionsMenu
                  actionsOpen={actionsOpen}
                  onToggle={() => setActionsOpen((v) => !v)}
                  onClose={() => setActionsOpen(false)}
                  onEnterSwapMode={() => { setActionsOpen(false); enterSwapMode() }}
                  onEnterTeamSwapMode={() => { setActionsOpen(false); enterTeamSwapMode() }}
                  onEnterReplaceMode={() => { setActionsOpen(false); enterReplaceMode() }}
                  onEnterChangeMode={() => { setActionsOpen(false); enterChangeMode() }}
                  onEnterSlotSwapMode={() => { setActionsOpen(false); enterSlotSwapMode() }}
                  onEnterAbsentMode={() => { setActionsOpen(false); enterAbsentMode() }}
                  onEnterSkipMode={() => { setActionsOpen(false); enterSkipMode() }}
                  hasSwapPlayers={!!onSwapPlayers}
                  hasSwapTeams={!!onSwapTeams}
                  hasReplacePlayer={!!onReplacePlayer}
                  hasChangePlayer={!!onChangePlayer}
                  hasSwapSlots={!!onSwapSlots}
                  hasSetAbsent={!!onSetAbsent}
                  hasSetSkipped={!!onSetGameSkipped}
                />
              )
            )}
            {shareSessionId && <ShareLinkPanel sessionId={shareSessionId} />}
            {/* Delete button */}
            {onDelete && !deleteConfirm && (
              <button
                type="button"
                onClick={() => setDeleteConfirm(true)}
                className="text-fg-dim hover:text-error px-2 py-1.5 rounded-lg hover:bg-error/10 transition-colors text-sm hit44"
                aria-label={t('summary.delete')}
                title={t('summary.delete')}
              >
                <Icon name="trash" size={14} />
              </button>
            )}
            {onDelete && deleteConfirm && (
              <button
                type="button"
                onClick={() => { onDelete(); setDeleteConfirm(false) }}
                disabled={deleteLoading}
                className="text-xs font-bold px-3 py-1.5 rounded-lg bg-error hover:brightness-110 text-fg transition-[filter] disabled-dim flex items-center gap-1.5 hit44"
              >
                {deleteLoading && <Spinner size={12} />}
                {deleteLoading ? t('summary.deleting') : t('summary.deleteConfirm')}
              </button>
            )}
            {deleteConfirm && (
              <button
                type="button"
                onClick={() => setDeleteConfirm(false)}
                aria-label={t('summary.deleteCancel')}
                className="inline-flex items-center justify-center text-xs text-fg-dim hover:text-fg px-2 py-1.5 rounded-lg border border-border bg-elevated transition-colors hit44"
              >
                <Icon name="close" size={14} />
              </button>
            )}
            {/* Close button — only when onClose is provided */}
            {onClose && !deleteConfirm && (
              <button
                type="button"
                onClick={onClose}
                className="text-fg-dim hover:text-fg px-3 py-1.5 rounded-lg hover:bg-elevated transition-colors text-sm hit44"
              >
                {t('summary.close')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Content */}
      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={activeTab === 'standings' ? standingsTabId : scheduleTabId}
        className="flex-1 overflow-auto px-4 pt-4 max-w-3xl mx-auto w-full"
        style={{
          paddingBottom: confirmBarsHeight > 0
            ? `calc(${confirmBarsHeight}px + 1rem)`
            : 'calc(3rem + env(safe-area-inset-bottom))',
        }}
      >
        {mode === 'swap' && !pendingSwap && (
          <div className="mb-3 rounded-xl bg-accent/10 border border-accent/30 px-3.5 py-2.5 flex flex-col gap-1">
            <span className="text-xs text-accent font-medium">
              {t(swapSelected ? 'summary.swapOne' : 'summary.swapStart')}
            </span>
            {swapError && (
              <ErrorText as="span" inherit className="text-2xs text-error">{swapError}</ErrorText>
            )}
          </div>
        )}
        {mode === 'absent' && (
          <div className="mb-3 rounded-xl bg-error/10 border border-error/30 px-3.5 py-2.5 flex flex-col gap-2">
            <span className="text-xs text-error font-medium">
              {absentPending.size > 0
                ? t('summary.absentSome', { count: absentPending.size })
                : t('summary.absentNone')}
            </span>
            <span className="text-2xs text-fg-dim">
              {t('summary.absentScope', { games: totalGames })}
            </span>
            <div className="flex flex-wrap gap-2">
              {[...playerMap.values()].map((p) => {
                const isSelected = absentPending.has(p.id)
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setAbsentPending((prev) => {
                        const next = new Set(prev)
                        if (next.has(p.id)) next.delete(p.id)
                        else next.add(p.id)
                        return next
                      })
                    }}
                    className={`min-h-11 text-xs font-medium px-3 py-1 rounded-lg border transition-colors focus-ring ${
                      isSelected
                        ? 'bg-error/10 border-error text-error font-semibold'
                        : 'bg-elevated border-border text-fg hover:border-error/60'
                    }`}
                  >
                    {p.name}{isSelected ? ' ✓' : ''}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        {mode === 'skip' && (
          <div className="mb-3 rounded-xl bg-warning/10 border border-warning/30 px-3.5 py-2.5 flex flex-col gap-1">
            <span className="text-xs text-warning font-medium">
              {flatSkippedCount > 0
                ? t('summary.skipSome', { count: flatSkippedCount })
                : t('summary.skipNone')}
            </span>
            <span className="text-2xs text-fg-dim">{t('summary.skipScope')}</span>
            {skipChanged && (
              <span className="text-2xs text-warning">
                {[...skipPending.entries()].map(([k, s]) => `${k}: ${[...s].map(id => playerMap.get(id)?.name ?? id).join(', ')}`).join(' · ')}
              </span>
            )}
          </div>
        )}
        {mode === 'replace' && (
          <div className="mb-3 rounded-xl bg-accent/10 border border-accent/30 px-3.5 py-2.5 flex flex-col gap-2">
            {replaceTarget === null ? (
              <span className="text-xs text-accent font-medium">{t('summary.replacePrompt')}</span>
            ) : (
              <>
                <span className="text-xs text-accent font-medium">
                  {t('summary.replaceWith', { name: playerMap.get(replaceTarget)?.name ?? '' })}
                </span>
                <div className="flex gap-2 items-center">
                  <Input
                    type="text"
                    value={replaceName}
                    onChange={(e) => setReplaceName(e.target.value)}
                    onKeyDown={async (e) => {
                      if (e.key === 'Enter' && replaceName.trim()) {
                        await onReplacePlayer?.(replaceTarget, replaceName.trim())
                        exitCurrentMode()
                      }
                    }}
                    placeholder={t('summary.namePlaceholder')}
                    aria-label={t('summary.namePlaceholder')}
                    autoFocus
                    className="flex-1 px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!replaceName.trim()) return
                      await onReplacePlayer?.(replaceTarget, replaceName.trim())
                      exitCurrentMode()
                    }}
                    disabled={!replaceName.trim() || saving}
                    className="text-xs font-semibold px-3.5 py-2 rounded-lg bg-accent hover:brightness-105 text-ground transition-[filter] disabled-dim disabled:cursor-not-allowed shrink-0 flex items-center gap-1.5 hit44"
                  >
                    {saving && <Spinner size={12} />}
                    {saving ? t('summary.saving') : `✓ ${t('legacy.save')}`}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        {mode === 'slotSwap' && (
          <div className="mb-3 rounded-xl bg-accent/10 border border-accent/30 px-3.5 py-2.5">
            {slotSwapError ? (
              <ErrorText as="span" inherit className="text-xs text-error">{slotSwapError}</ErrorText>
            ) : (
              <span className="text-xs text-accent font-medium">{t('legacy.summaryModal.dragHint')}</span>
            )}
          </div>
        )}
        {mode === 'teamSwap' && (
          <div className="mb-3 rounded-xl bg-accent/10 border border-accent/30 px-3.5 py-2.5">
            {teamSwapError ? (
              <ErrorText as="span" inherit className="text-xs text-error">{teamSwapError}</ErrorText>
            ) : (
              <span className="text-xs text-accent font-medium">{t('legacy.summaryModal.teamSwapHint')}</span>
            )}
          </div>
        )}
        {mode === 'change' && (
          <div className="mb-3 rounded-xl bg-accent/10 border border-accent/30 px-3.5 py-2.5 flex flex-col gap-2">
            {changeTarget === null ? (
              <span className="text-xs text-accent font-medium">{t('summary.changePrompt')}</span>
            ) : (
              <>
                <span className="text-xs text-accent font-medium">
                  {t('legacy.summaryModal.changePrefix')}{' '}<strong>{playerMap.get(changeTarget.playerId)?.name ?? '?'}</strong> {' '}{t('legacy.summaryModal.changeSuffix', { slot: changeTarget.slot + 1, court: courtLabel(courtNames, changeTarget.court) })}</span>
                <div className="flex gap-2 items-center">
                  <Input
                    type="text"
                    value={changeName}
                    onChange={(e) => { setChangeName(e.target.value); setChangeError(null) }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && changeName.trim()) {
                        const name = changeName.trim()
                        const validation = validateChangeName(changeTarget, name, result.schedule, playerMap)
                        if (validation.error) { setChangeError(validation.error); return }
                        setPendingChange({ target: changeTarget, newName: name, b2b: validation.b2b })
                      }
                    }}
                    placeholder={t('summary.namePlaceholder')}
                    aria-label={t('summary.namePlaceholder')}
                    autoFocus
                    className="flex-1 px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!changeName.trim()) return
                      const name = changeName.trim()
                      const validation = validateChangeName(changeTarget, name, result.schedule, playerMap)
                      if (validation.error) { setChangeError(validation.error); return }
                      setPendingChange({ target: changeTarget, newName: name, b2b: validation.b2b })
                    }}
                    disabled={!changeName.trim() || saving}
                    className="text-xs font-semibold px-3.5 py-2 rounded-lg bg-accent hover:brightness-105 text-ground transition-[filter] disabled-dim disabled:cursor-not-allowed shrink-0 hit44"
                  >
                    {t('summary.next')}
                  </button>
                </div>
                {changeError && (
                  <ErrorText as="span" inherit className="text-2xs text-error">{changeError}</ErrorText>
                )}
              </>
            )}
          </div>
        )}
        {activeTab === 'standings' ? (
          <StandingsTab
            players={standingsPlayers}
            schedule={result.schedule}
            gameScores={gameScores}
            playedGames={playedArr}
            absentPlayerIds={standingsAbsentIds}
            skippedPlayers={standingsSkipped}
            courtNames={courtNames}
            interactive={standingsInteractive}
          />
        ) : (
          <>
            {/* v4.1 Top Quick-Highlight Picker + Round Jump — FigCraft 03.6 / 03.7 */}
            {standalone && mode === 'idle' && standingsPlayers.length > 0 && (
              <div className="mb-3 flex flex-col gap-2">
                {highlightedPlayerId ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/40 bg-accent/10 px-3 py-1.5">
                    <span className="text-xs font-semibold text-accent truncate">
                      {playerMap.get(highlightedPlayerId)?.name ?? highlightedPlayerId}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setOnlyHighlighted((v) => !v)}
                        aria-pressed={onlyHighlighted}
                        className={`hit44 rounded-lg px-2.5 py-1 text-2xs font-medium border transition-colors ${
                          onlyHighlighted
                            ? 'bg-accent text-ground border-accent font-semibold'
                            : 'bg-surface border-border text-fg-dim hover:text-fg'
                        }`}
                      >
                        {t('summary.onlyMyMatches')}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setHighlightedPlayerId(null); setOnlyHighlighted(false) }}
                        className="hit44 text-xs font-medium text-fg hover:underline shrink-0"
                      >
                        {t('legacy.clear')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className={`grid gap-2 ${roundCount > 1 ? 'grid-cols-[minmax(0,1fr)_auto]' : 'grid-cols-1'}`}>
                    <Select
                      aria-label={t('legacy.playerStats.tapHint')}
                      value=""
                      onChange={(e) => {
                        setHighlightedPlayerId(e.target.value || null)
                        setOnlyHighlighted(false)
                        setSelectedRound(null)
                      }}
                      className="mt-0 text-xs"
                    >
                      <option value="">{t('legacy.playerStats.tapHint')}</option>
                      {[...standingsPlayers]
                        .sort((a, b) => a.name.localeCompare(b.name))
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </Select>
                    {roundCount > 1 && (
                      <Select
                        aria-label={t('summary.roundJump')}
                        value={selectedRound === null ? '' : String(selectedRound)}
                        onChange={(e) => setSelectedRound(e.target.value === '' ? null : Number(e.target.value))}
                        className="mt-0 text-xs font-mono tabular-nums"
                      >
                        <option value="">{t('summary.allRounds')}</option>
                        {Array.from({ length: roundCount }, (_, idx) => (
                          <option key={idx} value={String(idx)}>
                            {t('summary.roundLabel', { n: idx + 1 })}
                          </option>
                        ))}
                      </Select>
                    )}
                  </div>
                )}
              </div>
            )}
            <ScheduleGrid
              data={{
                result,
                slotsPerCourt,
                courtNames,
                sessionStart,
                slotMinutes,
                playerMap,
                playedGames: playedArr,
                gameScores,
                scoring,
                effectiveAbsent,
                effectiveSkipped,
                highlightedPlayerId,
                filterToHighlighted: onlyHighlighted,
                selectedRound: onlyHighlighted ? null : selectedRound,
              }}
              mode={mode}
              locked={locked || readOnly}
              saving={saving}
              scores={gridScores}
              interaction={gridInteraction}
              onTogglePlayedGame={onTogglePlayedGame}
              onSkipToggle={toggleSkipForGame}
            />
          </>
        )}

        {/* Player Stats — collapsed behind 1-row summary toggle in standalone mode (FigCraft 03.6) */}
        {activeTab === 'schedule' && (
          standalone ? (
            standingsPlayers.length > 0 && result.schedule.length > 0 && (
              <div className="mt-5 flex flex-col gap-2">
                <Card variant="flush" radius="xl">
                  <button
                    type="button"
                    onClick={() => setStatsExpanded((v) => !v)}
                    aria-expanded={statsExpanded}
                    className="w-full min-h-11 px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-elevated/40 transition-colors focus-ring"
                  >
                    <span className="text-xs font-medium text-fg">
                      {statsExpanded
                        ? `${standingsPlayers.length} ${t('nav.players').toLowerCase()}`
                        : t('summary.playerStatsExpand', { count: standingsPlayers.length })}
                    </span>
                    <span className="text-xs font-semibold text-accent shrink-0">
                      {statsExpanded ? t('summary.playerStatsHide') : t('summary.playerStatsShow')}
                    </span>
                  </button>
                </Card>
                {statsExpanded && (
                  <PlayerStatsPanel
                    schedule={result.schedule}
                    playerMap={playerMap}
                    absentPlayers={absentPlayers}
                    standalone={standalone}
                    highlightedPlayerId={highlightedPlayerId}
                    onSelectPlayer={(id) => {
                      setHighlightedPlayerId((prev) => prev === id ? null : id)
                      setSelectedRound(null)
                    }}
                  />
                )}
              </div>
            )
          ) : (
            <div className="mt-5">
              <PlayerStatsPanel
                schedule={result.schedule}
                playerMap={playerMap}
                absentPlayers={absentPlayers}
                standalone={standalone}
                highlightedPlayerId={highlightedPlayerId}
                onSelectPlayer={(id) => {
                  setHighlightedPlayerId((prev) => prev === id ? null : id)
                  setSelectedRound(null)
                }}
              />
            </div>
          )
        )}
      </div>

      <div ref={confirmBarsRef} className="fixed inset-x-0 bottom-0 z-overlay">
        <ConfirmBars
          pendingSwap={pendingSwap}
          onCancelSwap={handleCancelSwap}
          onConfirmSwap={handleConfirmSwap}
          absentChanged={absentChanged}
          absentPending={absentPending}
          onCancelAbsent={exitCurrentMode}
          onConfirmAbsent={handleConfirmAbsent}
          skipChanged={skipChanged}
          skipPending={skipPending}
          onCancelSkip={exitCurrentMode}
          onConfirmSkip={handleConfirmSkip}
          pendingSlotSwap={pendingSlotSwap}
          onCancelSlotSwap={handleCancelSlotSwap}
          onConfirmSlotSwap={handleConfirmSlotSwap}
          pendingTeamSwap={pendingTeamSwap}
          onCancelTeamSwap={handleCancelTeamSwap}
          onConfirmTeamSwap={handleConfirmTeamSwap}
          pendingChange={pendingChange}
          onCancelChange={handleCancelChange}
          onConfirmChange={handleConfirmChange}
          playerMap={playerMap}
          schedule={result.schedule}
          saving={saving}
          courtLabel={(i) => courtLabel(courtNames, i)}
        />
      </div>
    </div>
  )
}
