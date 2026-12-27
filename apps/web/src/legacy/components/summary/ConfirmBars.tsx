import type { Player, ScheduleSlot } from '../../types'
import type { SwapTarget, TeamSwapTarget } from '../../utils/swap'
import type { SlotSwapTarget } from '../../utils/slotSwap'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import { Card } from '@/components/Card'
import Icon from '@/components/Icon'
import { Spinner } from '@/components/Spinner'
import { t } from '@/i18n'

type BarTone = 'accent' | 'danger'

const TONE_MAP: Record<BarTone, { btn: string; btnText: string }> = {
  accent: { btn: 'bg-accent hover:brightness-105', btnText: 'text-ground' },
  danger: { btn: 'bg-error hover:brightness-110', btnText: 'text-fg' },
}

const SPINNER = <Spinner size={12} />

function ConfirmActionBar({
  tone,
  description,
  warning,
  extraWarning,
  onCancel,
  onConfirm,
  saving,
  children,
}: {
  tone: BarTone
  description: React.ReactNode
  warning?: string
  extraWarning?: string
  onCancel: () => void
  onConfirm: () => void
  saving: boolean
  children?: React.ReactNode
}) {
  const c = TONE_MAP[tone]
  useEscapeKey(onCancel)
  return (
    <div className="fixed bottom-0 left-0 right-0 z-overlay bg-ground/95 backdrop-blur-sm border-t border-border-subtle px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="max-w-3xl mx-auto">
        <Card padding="sm" radius="xl" className="border-border flex flex-col gap-3">
          {children}
          <div className="min-w-0">
            <div role="status" className="text-sm font-medium text-fg">{description}</div>
            {warning && (
              <p className="flex items-center gap-1.5 text-xs text-error mt-1">
                <Icon name="alert" size={14} className="shrink-0" />
                <span>{warning}</span>
              </p>
            )}
            {extraWarning && (
              <p className="flex items-center gap-1.5 text-xs text-warning mt-1">
                <Icon name="alert" size={14} className="shrink-0" />
                <span>{extraWarning}</span>
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              className="min-h-11 rounded-xl border border-border bg-elevated px-3 text-xs font-semibold text-fg hover:bg-surface transition-colors disabled-dim hit44 focus-ring"
              aria-label={t('summary.cancel')}
            >
              {t('summary.cancel')}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={saving}
              className={`min-h-11 hit44 rounded-xl px-4 text-xs font-semibold ${c.btn} ${c.btnText} transition-[filter] disabled-dim flex items-center justify-center gap-1.5 focus-ring`}
            >
              {saving && SPINNER}
              {saving ? t('common.loading') : t('legacy.confirm')}
            </button>
          </div>
        </Card>
      </div>
    </div>
  )
}

// ── Sub-components for each confirm bar ─────────────────────────────────────

function SlotSwapConfirmBar({
  pendingSlotSwap,
  schedule,
  playerMap,
  courtLabel,
  onCancel,
  onConfirm,
  saving,
}: {
  pendingSlotSwap: { g1: SlotSwapTarget; g2: SlotSwapTarget }
  schedule: ScheduleSlot[]
  playerMap: Map<string, Player>
  courtLabel: (i: number) => string
  onCancel: () => void
  onConfirm: () => void
  saving: boolean
}) {
  const slotInfo = (t: { slot: number; court: number }) => {
    const game = schedule.find((g) => g.slot === t.slot && g.court === t.court)
    const label = `Slot ${t.slot + 1} - ${courtLabel(t.court)}`
    if (!game) return { label, players: '' }
    const aNames = game.teamA.map((id) => playerMap.get(id)?.name ?? id).join(' & ')
    const bNames = game.teamB.map((id) => playerMap.get(id)?.name ?? id).join(' & ')
    return { label, players: `${aNames} vs ${bNames}` }
  }
  const s1 = slotInfo(pendingSlotSwap.g1)
  const s2 = slotInfo(pendingSlotSwap.g2)

  return (
    <ConfirmActionBar
      tone="accent"
      description={
        <div className="flex flex-col gap-1.5">
          <div>
            <span className="text-xs font-mono tabular-nums font-medium text-accent">{s1.label}</span>
            {s1.players && <p className="text-xs text-fg leading-snug mt-0.5">{s1.players}</p>}
          </div>
          <div className="flex items-center gap-1.5">
            <div className="h-px flex-1 bg-border-subtle" />
            <span className="text-2xs text-accent font-bold">{t('legacy.confirmBars.switch')}</span>
            <div className="h-px flex-1 bg-border-subtle" />
          </div>
          <div>
            <span className="text-xs font-mono tabular-nums font-medium text-accent">{s2.label}</span>
            {s2.players && <p className="text-xs text-fg leading-snug mt-0.5">{s2.players}</p>}
          </div>
        </div>
      }
      warning="Cannot be undone"
      onCancel={onCancel}
      onConfirm={onConfirm}
      saving={saving}
    />
  )
}

function TeamSwapConfirmBar({
  pendingTeamSwap,
  schedule,
  playerMap,
  onCancel,
  onConfirm,
  saving,
}: {
  pendingTeamSwap: { t1: TeamSwapTarget; t2: TeamSwapTarget }
  schedule: ScheduleSlot[]
  playerMap: Map<string, Player>
  onCancel: () => void
  onConfirm: () => void
  saving: boolean
}) {
  const t1game = schedule.find(g => g.slot === pendingTeamSwap.t1.slot && g.court === pendingTeamSwap.t1.court)
  const t2game = schedule.find(g => g.slot === pendingTeamSwap.t2.slot && g.court === pendingTeamSwap.t2.court)
  const t1names = t1game
    ? (pendingTeamSwap.t1.team === 'A' ? t1game.teamA : t1game.teamB).map(id => playerMap.get(id)?.name ?? id).join(' & ')
    : '?'
  const t2names = t2game
    ? (pendingTeamSwap.t2.team === 'A' ? t2game.teamA : t2game.teamB).map(id => playerMap.get(id)?.name ?? id).join(' & ')
    : '?'

  return (
    <ConfirmActionBar
      tone="accent"
      description={
        <>
          <span className="text-accent font-semibold">{t1names}</span>
          {' '}⇄{' '}
          <span className="text-accent font-semibold">{t2names}</span>
        </>
      }
      warning="Cannot be undone"
      onCancel={onCancel}
      onConfirm={onConfirm}
      saving={saving}
    />
  )
}

function ChangeConfirmBar({
  pendingChange,
  playerMap,
  courtLabel,
  onCancel,
  onConfirm,
  saving,
}: {
  pendingChange: { target: SwapTarget; newName: string; b2b: boolean }
  playerMap: Map<string, Player>
  courtLabel: (i: number) => string
  onCancel: () => void
  onConfirm: () => void
  saving: boolean
}) {
  const oldName = playerMap.get(pendingChange.target.playerId)?.name ?? pendingChange.target.playerId

  return (
    <ConfirmActionBar
      tone="accent"
      description={
        <>
          <span className="text-fg-dim line-through">{oldName}</span>
          {' '}→{' '}
          <span className="text-accent font-semibold">{pendingChange.newName}</span>
          <span className="text-fg-dim ml-1">{t('legacy.confirmBars.slotCourt', { slot: pendingChange.target.slot + 1, court: courtLabel(pendingChange.target.court) })}</span>
        </>
      }
      warning="Cannot be undone"
      extraWarning={pendingChange.b2b ? `${pendingChange.newName} plays back-to-back` : undefined}
      onCancel={onCancel}
      onConfirm={onConfirm}
      saving={saving}
    />
  )
}

// ── Main component ──────────────────────────────────────────────────────────

interface ConfirmBarsProps {
  // Swap players
  pendingSwap: { t1: SwapTarget; t2: SwapTarget } | null
  onCancelSwap: () => void
  onConfirmSwap: () => void

  // Absent
  absentChanged: boolean
  absentPending: Set<string>
  onCancelAbsent: () => void
  onConfirmAbsent: () => void

  // Skip per-game
  skipChanged?: boolean
  skipPending?: Map<string, Set<string>>
  onCancelSkip?: () => void
  onConfirmSkip?: () => void

  // Slot swap
  pendingSlotSwap: { g1: SlotSwapTarget; g2: SlotSwapTarget } | null
  onCancelSlotSwap: () => void
  onConfirmSlotSwap: () => void

  // Team swap
  pendingTeamSwap: { t1: TeamSwapTarget; t2: TeamSwapTarget } | null
  onCancelTeamSwap: () => void
  onConfirmTeamSwap: () => void

  // Change player
  pendingChange: { target: SwapTarget; newName: string; b2b: boolean } | null
  onCancelChange: () => void
  onConfirmChange: () => void

  // Display data
  playerMap: Map<string, Player>
  schedule: ScheduleSlot[]
  saving: boolean
  courtLabel: (i: number) => string
}

export default function ConfirmBars({
  pendingSwap,
  onCancelSwap,
  onConfirmSwap,
  absentChanged,
  absentPending,
  onCancelAbsent,
  onConfirmAbsent,
  skipChanged = false,
  skipPending,
  onCancelSkip,
  onConfirmSkip,
  pendingSlotSwap,
  onCancelSlotSwap,
  onConfirmSlotSwap,
  pendingTeamSwap,
  onCancelTeamSwap,
  onConfirmTeamSwap,
  pendingChange,
  onCancelChange,
  onConfirmChange,
  playerMap,
  schedule,
  saving,
  courtLabel,
}: ConfirmBarsProps) {
  if (!pendingSwap && !absentChanged && !skipChanged && !pendingSlotSwap && !pendingTeamSwap && !pendingChange) {
    return null
  }

  return (
    <>
      {pendingSwap && (
        <ConfirmActionBar
          tone="accent"
          description={
            <>
              <span className="text-accent font-semibold">{playerMap.get(pendingSwap.t1.playerId)?.name}</span>
              {' '}⇄{' '}
              <span className="text-accent font-semibold">{playerMap.get(pendingSwap.t2.playerId)?.name}</span>
            </>
          }
          warning="Cannot be undone"
          onCancel={onCancelSwap}
          onConfirm={onConfirmSwap}
          saving={saving}
        />
      )}

      {absentChanged && (
        <ConfirmActionBar
          tone="danger"
          description={
            absentPending.size === 0
              ? 'Remove all absent tags'
              : [...playerMap.values()].filter(p => absentPending.has(p.id)).map(p => p.name).join(', ')
          }
          warning="Won't receive rating deltas"
          onCancel={onCancelAbsent}
          onConfirm={onConfirmAbsent}
          saving={saving}
        />
      )}

      {skipChanged && skipPending && onCancelSkip && onConfirmSkip && (
        <ConfirmActionBar
          tone="accent"
          description={
            [...skipPending.entries()].length === 0
              ? 'Clear all skips'
              : [...skipPending.entries()].map(([k, s]) => `${k}: ${[...s].map(id => playerMap.get(id)?.name ?? id).join(', ')}`).join(' · ')
          }
          warning="Skipped players won't receive rating deltas"
          onCancel={onCancelSkip}
          onConfirm={onConfirmSkip}
          saving={saving}
        />
      )}

      {pendingSlotSwap && (
        <SlotSwapConfirmBar
          pendingSlotSwap={pendingSlotSwap}
          schedule={schedule}
          playerMap={playerMap}
          courtLabel={courtLabel}
          onCancel={onCancelSlotSwap}
          onConfirm={onConfirmSlotSwap}
          saving={saving}
        />
      )}

      {pendingTeamSwap && (
        <TeamSwapConfirmBar
          pendingTeamSwap={pendingTeamSwap}
          schedule={schedule}
          playerMap={playerMap}
          onCancel={onCancelTeamSwap}
          onConfirm={onConfirmTeamSwap}
          saving={saving}
        />
      )}

      {pendingChange && (
        <ChangeConfirmBar
          pendingChange={pendingChange}
          playerMap={playerMap}
          courtLabel={courtLabel}
          onCancel={onCancelChange}
          onConfirm={onConfirmChange}
          saving={saving}
        />
      )}
    </>
  )
}
