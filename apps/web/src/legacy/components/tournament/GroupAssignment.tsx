import { useState } from 'react'
import type { GroupId, TournamentPair } from '../../utils/tournament'
import { Button } from '../../../components/Button'
import Icon from '../../../components/Icon'
import { t } from '../../../i18n'
import { Card } from '../../../components/Card'

const GROUP_IDS: GroupId[] = ['A', 'B', 'C', 'D']
const GROUP_HEAD_CLASS = 'bg-elevated border-b border-border-subtle text-fg'

interface ActiveSlot {
  groupId: GroupId
  slotIndex: number
}

interface GroupAssignmentProps {
  pairs: TournamentPair[]
  groups: Record<GroupId, (string | null)[]>
  onAddPairToGroup: (pairId: string, groupId: GroupId, slotIndex: number) => void
  onRemovePairFromGroup: (pairId: string) => void
  onConfirmGroups: () => void
  isLoading?: boolean
}

export default function GroupAssignment({
  pairs,
  groups,
  onAddPairToGroup,
  onRemovePairFromGroup,
  onConfirmGroups,
  isLoading,
}: GroupAssignmentProps) {
  const [activeSlot, setActiveSlot] = useState<ActiveSlot | null>(null)

  const assignedIds = new Set(Object.values(groups).flat().filter(Boolean) as string[])
  const unassigned = pairs.filter((p) => !assignedIds.has(p.id))
  const allFull = GROUP_IDS.every((g) => groups[g].every((id) => id !== null))

  const getPairName = (id: string) => pairs.find((p) => p.id === id)?.name ?? id

  const slotNumber = (groupId: GroupId, slotIndex: number) =>
    GROUP_IDS.indexOf(groupId) * 4 + slotIndex + 1

  const isActive = (groupId: GroupId, slotIndex: number) =>
    activeSlot?.groupId === groupId && activeSlot?.slotIndex === slotIndex

  const handleSlotTap = (groupId: GroupId, slotIndex: number) => {
    if (isActive(groupId, slotIndex)) {
      setActiveSlot(null)
    } else {
      setActiveSlot({ groupId, slotIndex })
    }
  }

  const handlePairTap = (pairId: string) => {
    if (!activeSlot) return
    onAddPairToGroup(pairId, activeSlot.groupId, activeSlot.slotIndex)
    setActiveSlot(null)
  }

  const activeLabel = activeSlot
    ? `Slot #${slotNumber(activeSlot.groupId, activeSlot.slotIndex)} · Group ${activeSlot.groupId} selected — pick a pair:`
    : null

  return (
    <div className="space-y-4">
      <p className="text-xs text-fg-dim text-center">
        {t('legacy.tapEmptySlot')}
      </p>

      {/* 2×2 group grid */}
      <div className="grid grid-cols-2 gap-3">
        {GROUP_IDS.map((g) => (
          <Card variant="flush" radius="xl" className="shadow-xs" key={g}>
            <div className={`px-3 py-1.5 flex justify-between items-center ${GROUP_HEAD_CLASS}`}>
              <span className="text-xs font-bold">{t('legacy.group.label', { group: g })}</span>
              <span className="text-xs font-mono tabular-nums text-fg-dim">{groups[g].filter(Boolean).length}/4</span>
            </div>
            <div className="p-2 flex flex-col gap-2">
              {[0, 1, 2, 3].map((slotIdx) => {
                const pairId = groups[g][slotIdx]
                const num = slotNumber(g, slotIdx)
                const active = isActive(g, slotIdx)

                if (pairId) {
                  return (
                    <div
                      key={slotIdx}
                      className="flex min-h-11 items-center gap-1.5 bg-elevated border border-border-subtle rounded-lg pl-2 pr-0.5 py-0.5"
                    >
                      <span className="text-2xs font-mono tabular-nums font-bold text-fg-dim shrink-0" style={{ minWidth: '18px' }}>
                        #{num}
                      </span>
                      <span className="min-w-0 text-xs text-fg truncate flex-1 font-medium">
                        {getPairName(pairId)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemovePairFromGroup(pairId)}
                        aria-label={`Remove ${getPairName(pairId)}`}
                        className="min-h-11 min-w-11 flex items-center justify-center rounded-lg text-fg-dim hover:text-fg hover:bg-surface active:bg-border transition-colors shrink-0 focus-ring"
                      >
                        <Icon name="close" size={14} />
                      </button>
                    </div>
                  )
                }

                return (
                  <button
                    key={slotIdx}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSlotTap(g, slotIdx)}
                    className={[
                      'flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 py-2 text-left transition-[background-color,border-color,box-shadow] shadow-xs focus-ring',
                      active
                        ? 'bg-accent/10 border border-accent ring-2 ring-accent/30'
                        : 'bg-elevated border border-dashed border-border hover:border-border-subtle hover:bg-surface/80',
                    ].join(' ')}
                  >
                    <span
                      className={`text-2xs font-mono tabular-nums font-bold shrink-0 ${active ? 'text-accent' : 'text-fg-dim'}`}
                      style={{ minWidth: '18px' }}
                    >
                      #{num}
                    </span>
                    <span className={`text-xs truncate ${active ? 'text-accent font-semibold' : 'text-fg-dim'}`}>
                      {active ? '← pick a pair below' : 'tap to fill'}
                    </span>
                  </button>
                )
              })}
            </div>
          </Card>
        ))}
      </div>

      {/* Unassigned pool */}
      {unassigned.length > 0 && (
        <div>
          <p className={`text-xs mb-2 ${activeSlot ? 'text-accent font-semibold' : 'text-fg-dim'}`}>
            {activeLabel ?? 'Unassigned — tap a slot above first'}
          </p>
          <div className="flex flex-wrap gap-2">
            {unassigned.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handlePairTap(p.id)}
                disabled={!activeSlot}
                className={[
                  'min-h-11 text-xs rounded-lg px-3 py-2 font-medium transition-[background-color,border-color,box-shadow] shadow-xs focus-ring',
                  activeSlot
                    ? 'bg-elevated text-accent border border-accent font-semibold hover:bg-surface active:scale-98'
                    : 'bg-surface text-fg-dim border border-border-subtle cursor-default',
                ].join(' ')}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Confirm button */}
      {allFull && (
        <Button
          className="mt-2 w-full"
          onClick={onConfirmGroups}
          loading={isLoading}
        >
          {isLoading ? 'Confirming…' : 'Confirm Groups'}
        </Button>
      )}
    </div>
  )
}
