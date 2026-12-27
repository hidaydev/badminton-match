import type { Player, MatchConstraint } from '../../types'
import { toPlayerId, toTimeString } from '../../types'
import { useStore } from '../../store'
import { computeTimeSlots, courtsAtTime } from '../../utils/time'
import { courtLabel } from '../../utils/courtLabel'
import { t } from '@/i18n'
import { Field, Select } from '@/components/Field'
import { Card } from '../../../components/Card'
import Icon from '../../../components/Icon'
import { SlotPicker } from './SlotPicker'

// ── Fix Match card ────────────────────────────────────────────────────────────
export function FixMatchCard({
  match,
  index,
  players,
  conflicts,
}: {
  match: MatchConstraint
  index: number
  players: Player[]
  conflicts: string[]
}) {
  const updateFixMatch = useStore((s) => s.updateFixMatch)
  const duplicateFixMatch = useStore((s) => s.duplicateFixMatch)
  const removeFixMatch = useStore((s) => s.removeFixMatch)
  const session = useStore((s) => s.session)
  const timeSlots = computeTimeSlots(session)
  const availableCourts = match.mode === 'pinned' && match.pinnedTime ? courtsAtTime(session, match.pinnedTime) : []

  const [A1, A2, B1, B2] = match.slots
  const used = [A1, A2, B1, B2].filter(Boolean)

  function setSlot(i: 0 | 1 | 2 | 3, val: string) {
    const next = [...match.slots] as MatchConstraint['slots']
    next[i] = toPlayerId(val)
    updateFixMatch(match.id, { slots: next })
  }

  function describe() {
    const name = (id: string) => players.find((p) => p.id === id)?.name ?? '?'
    const teamA = [A1, A2].filter(Boolean)
    const teamB = [B1, B2].filter(Boolean)
    if (teamA.length === 0 && teamB.length === 0) return null
    const side = (ids: string[]) => ids.length === 0 ? 'anyone' : ids.map(name).join(' + ')
    if (teamA.length > 0 && teamB.length === 0) return `${side(teamA)} paired together — opponents open`
    if (teamA.length === 0 && teamB.length > 0) return `${side(teamB)} paired together — opponents open`
    return `${side([A1, A2])} vs ${side([B1, B2])}`
  }

  const hint = describe()
  const isPinned = match.mode === 'pinned'

  return (
    <Card padding="sm" radius="xl" className={`flex flex-col gap-2.5 ${isPinned ? 'border-accent/50' : ''}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono tabular-nums text-fg-dim font-medium">{t('wizard.constraints.match', { n: index + 1 })}</span>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => duplicateFixMatch(match.id)}
            className="inline-flex min-h-11 items-center justify-center text-xs text-fg-dim hover:text-fg px-2.5 py-1.5 rounded-lg hover:bg-elevated transition-colors focus-ring"
          >
            {t('legacy.copy')}
          </button>
          <button
            type="button"
            onClick={() => removeFixMatch(match.id)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center text-xs text-fg-dim hover:text-error px-2.5 py-1.5 rounded-lg hover:bg-elevated transition-colors focus-ring"
            aria-label={t('wizard.constraints.remove')}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      </div>

      {/* Mode toggle */}
      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => updateFixMatch(match.id, { mode: 'flexible' } as Partial<MatchConstraint>)}
          className={`hit44 text-xs px-3 py-1 rounded-lg border font-medium transition-colors ${
            !isPinned
              ? 'bg-elevated border-border text-fg'
              : 'bg-ground border-border-subtle text-fg-dim hover:text-fg'
          }`}
        >
          {t('legacy.flexible')}
        </button>
        <button
          type="button"
          onClick={() => updateFixMatch(match.id, { mode: 'pinned' })}
          className={`hit44 text-xs px-3 py-1 rounded-lg border font-medium transition-colors ${
            isPinned
              ? 'bg-accent/15 border-accent/40 text-accent'
              : 'bg-ground border-border-subtle text-fg-dim hover:text-fg'
          }`}
        >
          {t('wizard.constraints.pinned')}
        </button>
      </div>

      {/* Player selectors */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="flex gap-1.5 flex-1 min-w-0">
          <SlotPicker label="A1" value={A1} onChange={(v) => setSlot(0, v)} players={players} exclude={used.filter((id) => id !== A1)} />
          <SlotPicker label="A2" value={A2} onChange={(v) => setSlot(1, v)} players={players} exclude={used.filter((id) => id !== A2)} />
        </div>
        <span className="text-fg-dim font-mono font-bold text-xs shrink-0 text-center">{t('shared.versus')}</span>
        <div className="flex gap-1.5 flex-1 min-w-0">
          <SlotPicker label="B1" value={B1} onChange={(v) => setSlot(2, v)} players={players} exclude={used.filter((id) => id !== B1)} />
          <SlotPicker label="B2" value={B2} onChange={(v) => setSlot(3, v)} players={players} exclude={used.filter((id) => id !== B2)} />
        </div>
      </div>

      {/* Time/Court pickers (pinned only) */}
      {match.mode === 'pinned' && (
        <div className="flex gap-2 items-end">
          <Field label={t('wizard.constraints.time')} className="flex-1">
            <Select
              value={match.pinnedTime}
              onChange={(e) => updateFixMatch(match.id, { pinnedTime: e.target.value || toTimeString(''), pinnedCourt: e.target.value ? match.pinnedCourt : 0 } as Partial<MatchConstraint>)}
              className="px-2 text-xs"
            >
              <option value="">{t('wizard.constraints.selectTime')}</option>
              {timeSlots.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </Select>
          </Field>
          <Field label={t('team.court')} className="flex-1">
            <Select
              value={match.pinnedCourt}
              onChange={(e) => updateFixMatch(match.id, { pinnedCourt: e.target.value ? Number(e.target.value) : 0 } as Partial<MatchConstraint>)}
              disabled={!match.pinnedTime}
              className="px-2 text-xs"
            >
              <option value="">{t('wizard.constraints.selectCourt')}</option>
              {availableCourts.map((c) => (
                <option key={c} value={c}>{courtLabel(session.courtNames, c)}</option>
              ))}
            </Select>
          </Field>
        </div>
      )}

      {/* Conflict warnings */}
      {conflicts.length > 0 && (
        <div className="flex flex-col gap-0.5">
          {conflicts.map((msg, i) => (
            <p key={i} className="text-2xs text-error flex items-center gap-1.5">
              <Icon name="alert" size={14} className="shrink-0" />
              <span>{msg}</span>
            </p>
          ))}
        </div>
      )}

      {/* Description hint */}
      {hint && !isPinned && (
        <p className="text-xs text-fg-dim bg-elevated border border-border-subtle rounded-lg px-3 py-1.5">
          {hint}
        </p>
      )}
      {hint && isPinned && match.pinnedTime && match.pinnedCourt !== undefined && (
        <p className="text-xs text-accent bg-accent/10 border border-accent/30 rounded-lg px-3 py-1.5">
          <span className="font-mono tabular-nums">{match.pinnedTime}</span> · {courtLabel(session.courtNames, match.pinnedCourt)} · {hint}
        </p>
      )}
    </Card>
  )
}
