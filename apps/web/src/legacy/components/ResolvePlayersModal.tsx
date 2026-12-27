import { useState } from 'react'
import type { Player } from '../types'
import type { PlayerSummary } from '../queries'
import type { ResolveEntry, ResolveResult } from '../utils/resolvePlayers'
import { buildResolveResult } from '../utils/resolvePlayers'
import { Button } from '../../components/Button'
import { Overlay } from '../../components/Overlay'
import { Select } from '../../components/Field'
import { t } from '../../i18n'

interface ResolvePlayersModalProps {
  open: boolean
  localPlayers: Player[]
  knownPlayers: PlayerSummary[]
  onResolve: (result: ResolveResult) => void
  onCancel: () => void
}

export default function ResolvePlayersModal({
  open,
  localPlayers,
  knownPlayers,
  onResolve,
  onCancel,
}: ResolvePlayersModalProps) {
  const [entries, setEntries] = useState<Record<string, ResolveEntry>>({})

  if (!open) return null

  const unresolved = localPlayers.filter((p) => {
    const normalized = p.name.trim().toLowerCase().replace(/\s+/g, ' ')
    return !knownPlayers.some((kp) => {
      const kn = kp.name.trim().toLowerCase().replace(/\s+/g, ' ')
      return kn === normalized
    })
  })

  const currentEntries: Record<string, ResolveEntry> = {}
  for (const p of unresolved) {
    currentEntries[p.id] = entries[p.id] ?? {
      player: p,
      mode: 'new' as const,
      mergeTarget: null,
    }
  }

  function setMode(playerId: string, mode: 'new' | 'merge') {
    setEntries((prev) => ({
      ...prev,
      [playerId]: { ...currentEntries[playerId], mode },
    }))
  }

  function setMergeTarget(playerId: string, target: string) {
    setEntries((prev) => ({
      ...prev,
      [playerId]: { ...currentEntries[playerId], mergeTarget: target },
    }))
  }

  function handleConfirm() {
    onResolve(buildResolveResult(unresolved, currentEntries))
  }

  const list = Object.values(currentEntries)
  const allResolved = list.length > 0 && list.every((e) => e.mode === 'new' || (e.mode === 'merge' && e.mergeTarget))

  return (
    <Overlay
      onClose={onCancel}
      title={t('legacy.title.resolvePlayers')}
      description={
        <>
          {t('legacy.resolve.intro', { count: list.length, plural: list.length > 1 ? 's' : '' })}{' '}
          <span className="text-success font-medium">{t('legacy.resolve.addNew')}</span>{' '}
          {t('legacy.resolve.or')}{' '}
          <span className="text-accent font-medium">{t('playerAdmin.merge.submit')}</span>{' '}
          {t('legacy.resolve.toExisting')}
        </>
      }
      footer={
        <div className="flex gap-2">
          <Button type="button" variant="secondary" className="flex-1" onClick={onCancel}>
            {t('legacy.cancel')}
          </Button>
          <Button
            type="button"
            variant="primary"
            className="flex-1"
            onClick={handleConfirm}
            disabled={!allResolved}
          >
            {t('legacy.confirm')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        {list.map((entry) => (
          <div key={entry.player.id} className="bg-elevated border border-border-subtle rounded-xl px-3 py-2.5 flex flex-col gap-2">
            <span className="text-sm font-semibold text-fg">{entry.player.name}</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                aria-pressed={entry.mode === 'new'}
                onClick={() => setMode(entry.player.id, 'new')}
                className={`min-h-11 flex-1 rounded-xl px-3 text-xs font-semibold transition-colors focus-ring ${
                  entry.mode === 'new'
                    ? 'bg-success/15 text-success border border-success/40'
                    : 'bg-surface text-fg-dim border border-border-subtle hover:text-fg hover:border-border'
                }`}
              >
                {t('legacy.resolve.addNewButton')}
              </button>
              <button
                type="button"
                aria-pressed={entry.mode === 'merge'}
                onClick={() => setMode(entry.player.id, 'merge')}
                className={`min-h-11 flex-1 rounded-xl px-3 text-xs font-semibold transition-colors focus-ring ${
                  entry.mode === 'merge'
                    ? 'bg-accent text-ground border border-accent'
                    : 'bg-surface text-fg-dim border border-border-subtle hover:text-fg hover:border-border'
                }`}
              >
                {t('legacy.resolve.mergeButton')}
              </button>
            </div>
            {entry.mode === 'merge' && (
              <Select
                value={entry.mergeTarget ?? ''}
                onChange={(e) => setMergeTarget(entry.player.id, e.target.value)}
                className="text-xs"
                aria-label={t('legacy.resolve.selectExisting')}
              >
                <option value="">{t('legacy.resolve.selectExisting')}</option>
                {knownPlayers.map((kp) => (
                  <option key={kp.name} value={kp.name}>
                    {t('legacy.resolve.playerOption', { name: kp.name, gender: kp.gender, tier: kp.tier })}
                  </option>
                ))}
              </Select>
            )}
            {entry.mode === 'merge' && entry.mergeTarget && (
              <p className="text-2xs text-fg-dim">
                {t('legacy.resolve.alias', { name: entry.player.name })}{' '}
                <span className="text-accent font-medium">{entry.mergeTarget}</span>.{' '}
                {t('legacy.autoResolveHint')}
              </p>
            )}
          </div>
        ))}
      </div>
    </Overlay>
  )
}