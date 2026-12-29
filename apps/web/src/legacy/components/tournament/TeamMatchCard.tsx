// apps/web/src/legacy/components/tournament/TeamMatchCard.tsx
import { useState } from 'react'
import { teamMatchOutcome, teamTarget, PARTAI_CLASSES, teamName, DEFAULT_TEAM_COURTS, type TeamMatch, type TeamInfo } from '../../utils/teamTournament'
import Icon from '../../../components/Icon'
import { t } from '@/i18n'
import { Button, IconButton } from '../../../components/Button'
import { Card } from '../../../components/Card'
import { Input } from '../../../components/Field'

interface PostProps {
  isPostMode: boolean
  onTogglePostMode: () => void
  partaiPhotos: (HTMLImageElement | undefined)[]
  onUploadPartai: (pi: number) => void
  onDownload: () => void | Promise<void>
  uploadedCount: number
}

export default function TeamMatchCard({
  match,
  teams,
  canEdit,
  saving,
  matchIdx,
  dirty,
  onChange,
  onUpdateCourt,
  onSave,
  postProps,
}: {
  match: TeamMatch
  teams: TeamInfo[]
  canEdit: boolean
  saving: boolean
  matchIdx: number
  dirty: boolean
  onChange: (matchIdx: number, partaiIdx: number, patch: Partial<{ scoreA: number | null; scoreB: number | null }>) => void
  onUpdateCourt: (matchIdx: number, name: string) => void
  onSave: () => void
  postProps?: PostProps
}) {
  const [exporting, setExporting] = useState(false)
  const out = teamMatchOutcome(match)
  const target = teamTarget(match.phase)
  const courts = match.courts ?? DEFAULT_TEAM_COURTS
  const nameA = teamName(teams, match.teamA)
  const nameB = teamName(teams, match.teamB)
  const phaseBadge = match.phase === 'final' ? 'FINAL' : 'GROUP'

  const getTeamPlayer = (teamId: string, cls: string) => {
    const team = teams.find((tm) => tm.id === teamId)
    return team?.players.find((p) => p.cls === cls)?.name ?? '—'
  }

  const handleDownload = async () => {
    if (!postProps || exporting) return
    setExporting(true)
    try {
      await postProps.onDownload()
    } finally {
      setExporting(false)
    }
  }

  return (
    <Card variant="flush" radius="xl">
      {/* 2-line responsive header so matchup names never truncate at 393px */}
      <div className="px-3.5 py-2.5 border-b border-border-subtle flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`shrink-0 text-2xs font-mono font-semibold px-1.5 py-0.5 rounded-lg ${
              match.phase === 'final'
                ? 'bg-accent/15 text-accent'
                : 'bg-elevated text-fg-dim'
            }`}>
              {phaseBadge}
            </span>
            <span className="text-sm font-semibold text-fg truncate">
              {nameA} <span className="text-fg-dim font-normal">{t('shared.versus')}</span> {nameB}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {out.complete && (
              <span className="text-xs font-mono font-bold text-accent tabular-nums">
                {out.aWins}–{out.bWins}
              </span>
            )}
            {postProps && (
              <IconButton
                variant={postProps.isPostMode ? 'primary' : 'secondary'}
                size="sm"
                label={t('tournament.postMode')}
                aria-pressed={postProps.isPostMode}
                onClick={postProps.onTogglePostMode}
              >
                <Icon name="camera" size={14} strokeWidth={2.2} />
              </IconButton>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-1.5">
            <span className="text-2xs font-mono text-fg-dim">{t('team.court')}</span>
            <Input
              type="text"
              value={courts[0]}
              onChange={(e) => onUpdateCourt(matchIdx, e.target.value)}
              disabled={!canEdit}
              className="mt-0 w-24 px-2 text-xs font-mono"
              placeholder={t('legacy.placeholder.court')}
              aria-label={`Court ${nameA} vs ${nameB}`}
            />
          </label>
          <span className="text-2xs font-mono text-fg-dim tabular-nums">
            {target} {t('legacy.ratingPlayer.pts')}
          </span>
        </div>
      </div>

      {/* Partai rows — v4.1 2-line stacked 3-column grid so player names breathe at 393px */}
      <div className="divide-y divide-border-subtle">
        {PARTAI_CLASSES.map(([clsA, clsB], pi) => {
          const pA1 = getTeamPlayer(match.teamA, clsA)
          const pA2 = getTeamPlayer(match.teamA, clsB)
          const pB1 = getTeamPlayer(match.teamB, clsA)
          const pB2 = getTeamPlayer(match.teamB, clsB)
          const sA = match.partai[pi].scoreA
          const sB = match.partai[pi].scoreB
          const aWon = sA !== null && sB !== null && sA > sB
          const bWon = sA !== null && sB !== null && sB > sA

          return (
            <div key={pi} className="px-3.5 py-2.5 flex items-center gap-2">
              <div className="flex-1 min-w-0 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                {/* Team A stacked */}
                <div className="flex flex-col gap-0.5 min-w-0 text-left">
                  <span className={`text-xs truncate ${aWon ? 'font-semibold text-fg' : bWon ? 'text-fg-dim' : 'font-medium text-fg'}`}>
                    {pA1}
                  </span>
                  <span className={`text-xs truncate ${aWon ? 'font-semibold text-fg' : bWon ? 'text-fg-dim' : 'font-medium text-fg'}`}>
                    {pA2}
                  </span>
                </div>

                {/* Center class label + score inputs */}
                <div className="flex flex-col items-center gap-1 shrink-0">
                  <span className="text-2xs font-mono font-semibold text-fg-dim uppercase leading-none">
                    {clsA} · {clsB}
                  </span>
                  <div className="flex items-center gap-1">
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={target}
                      value={sA ?? ''}
                      onChange={(e) => onChange(matchIdx, pi, { scoreA: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })}
                      disabled={!canEdit}
                      className="mt-0 w-12 px-1 text-sm font-mono font-bold text-center tabular-nums"
                      aria-label={`Score ${nameA} partai ${pi + 1}`}
                    />
                    <span className="text-fg-dim text-xs font-mono shrink-0">–</span>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={target}
                      value={sB ?? ''}
                      onChange={(e) => onChange(matchIdx, pi, { scoreB: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })}
                      disabled={!canEdit}
                      className="mt-0 w-12 px-1 text-sm font-mono font-bold text-center tabular-nums"
                      aria-label={`Score ${nameB} partai ${pi + 1}`}
                    />
                  </div>
                </div>

                {/* Team B stacked */}
                <div className="flex flex-col gap-0.5 min-w-0 text-right">
                  <span className={`text-xs truncate ${bWon ? 'font-semibold text-fg' : aWon ? 'text-fg-dim' : 'font-medium text-fg'}`}>
                    {pB1}
                  </span>
                  <span className={`text-xs truncate ${bWon ? 'font-semibold text-fg' : aWon ? 'text-fg-dim' : 'font-medium text-fg'}`}>
                    {pB2}
                  </span>
                </div>
              </div>

              {/* Inline camera icon per partai (post mode) */}
              {postProps?.isPostMode && (
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => postProps.onUploadPartai(pi)}
                    className="w-8 h-8 rounded-full bg-elevated border border-border-subtle flex items-center justify-center active:bg-border text-fg-dim hover:text-fg transition-colors focus-ring hit44"
                    aria-label={`Upload photo for ${clsA}${clsB}`}
                  >
                    <Icon name="camera" size={13} strokeWidth={2.2} />
                  </button>
                  {postProps.partaiPhotos[pi] && (
                    <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-success border border-surface" />
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Footer: only render Save when dirty (eliminates dead repeated Save rows) */}
      {((canEdit && dirty) || postProps?.isPostMode) && (
        <div className="px-3.5 py-2.5 border-t border-border-subtle flex items-center gap-2">
          {canEdit && dirty && (
            <Button
              variant="primary"
              size="sm"
              className="flex-1"
              onClick={onSave}
              disabled={saving}
            >
              {saving ? t('common.loading') : t('teamTournament.save')}
            </Button>
          )}

          {postProps?.isPostMode && (
            <IconButton
              variant="primary"
              label={t('tournament.downloadPosts')}
              loading={exporting}
              onClick={() => void handleDownload()}
              disabled={postProps.uploadedCount === 0 || exporting}
            >
              <Icon name="download-tray" size={14} />
            </IconButton>
          )}
        </div>
      )}
    </Card>
  )
}
