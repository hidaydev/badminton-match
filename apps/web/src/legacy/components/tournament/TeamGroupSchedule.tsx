// apps/web/src/legacy/components/tournament/TeamGroupSchedule.tsx
import { useState } from 'react'
import {
  teamName,
  PARTAI_CLASSES,
  type TeamMatch,
  type TeamInfo,
} from '../../utils/teamTournament'
import { buildTeamMatchFiles } from '../../utils/teamMatchExport'
import { useImageUploadMap } from '../../hooks/useImageUploadMap'
import TeamMatchCard from './TeamMatchCard'
import { Button } from '../../../components/Button'
import { Chip } from '../../../components/Chip'
import { FileInput } from '../../../components/Field'
import { shareOrDownload } from '../../utils/share'
import { t } from '../../../i18n'

interface TeamGroupScheduleProps {
  teams: TeamInfo[]
  matches: TeamMatch[]
  canEdit: boolean
  saving: boolean
  loadOverlays: () => Promise<Record<string, HTMLImageElement | undefined>>
  partaiPhotos: Record<string, HTMLImageElement>
  postModeMatches: Record<string, boolean>
  onChangePartai: (matchIdx: number, partaiIdx: number, patch: Partial<{ scoreA: number | null; scoreB: number | null }>) => void
  onUpdateCourt: (matchIdx: number, name: string) => void
  dirtyByMatchId: Record<string, boolean>
  onSave: () => void
  onDraw: () => void
  onSetPartaiPhoto: (key: string, img: HTMLImageElement) => void
  onSetPostMode: (matchId: string, on: boolean) => void
}

export default function TeamGroupSchedule({
  teams,
  matches,
  canEdit,
  saving,
  loadOverlays,
  partaiPhotos,
  postModeMatches,
  onChangePartai,
  onUpdateCourt,
  dirtyByMatchId,
  onSave,
  onDraw,
  onSetPartaiPhoto,
  onSetPostMode,
}: TeamGroupScheduleProps) {
  const groupMatches = matches.filter((m) => m.phase === 'group')

  const { fileInputRef, openUpload, onFileChange } = useImageUploadMap(onSetPartaiPhoto)

  const uploadedCount = (matchId: string): number => {
    let count = 0
    for (let i = 0; i < PARTAI_CLASSES.length; i++) {
      if (partaiPhotos[`${matchId}-${i}`]) count++
    }
    return count
  }

  const handleDownload = async (m: TeamMatch) => {
    const tNameA = teamName(teams, m.teamA)
    const tNameB = teamName(teams, m.teamB)
    const slug = `${tNameA.toLowerCase().replace(/\s+/g, '-')}-vs-${tNameB.toLowerCase().replace(/\s+/g, '-')}`

    const overlays = await loadOverlays()
    const { files } = await buildTeamMatchFiles({
      teams,
      match: m,
      partaiPhotos,
      photoKey: (pi) => `${m.id}-${pi}`,
      overlays,
      matchSubtitle: 'GROUP MATCH',
      summarySubtitle: 'GROUP STAGE',
      filePrefix: slug,
    })

    if (files.length === 0) return
    await shareOrDownload(files, `${tNameA} vs ${tNameB}`)
  }

  const [selectedTeam, setSelectedTeam] = useState<string>('all')
  const visibleMatches = selectedTeam === 'all'
    ? groupMatches
    : groupMatches.filter((m) => m.teamA === selectedTeam || m.teamB === selectedTeam)

  return (
    <div className="flex flex-col gap-4">
      {canEdit && groupMatches.length === 0 && (
        <Button className="w-full" onClick={onDraw} disabled={saving}>
          {t('legacy.groupDrawTitle')}</Button>
      )}

      {groupMatches.length > 0 && teams.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 -my-0.5 no-scrollbar text-xs">
          <Chip
            variant="pill"
            size="sm"
            selected={selectedTeam === 'all'}
            onClick={() => setSelectedTeam('all')}
            className="shrink-0"
          >
            {t('tournament.allTeams')}
          </Chip>
          {teams.map((tm) => (
            <Chip
              key={tm.id}
              variant="pill"
              size="sm"
              selected={selectedTeam === tm.id}
              onClick={() => setSelectedTeam(tm.id)}
              className="shrink-0"
            >
              {tm.name}
            </Chip>
          ))}
        </div>
      )}

      {visibleMatches.map((m) => {
        const matchIdx = matches.indexOf(m)
        const isPostMode = postModeMatches[m.id] ?? false

        return (
          <TeamMatchCard
            key={m.id}
            match={m}
            teams={teams}
            canEdit={canEdit}
            saving={saving}
            matchIdx={matchIdx}
            dirty={dirtyByMatchId[m.id] ?? false}
            onChange={onChangePartai}
            onUpdateCourt={onUpdateCourt}
            onSave={onSave}
            postProps={{
              isPostMode,
              onTogglePostMode: () => onSetPostMode(m.id, !isPostMode),
              partaiPhotos: PARTAI_CLASSES.map((_, pi) => partaiPhotos[`${m.id}-${pi}`]),
              onUploadPartai: (pi) => openUpload(`${m.id}-${pi}`),
              onDownload: () => handleDownload(m),
              uploadedCount: uploadedCount(m.id),
            }}
          />
        )
      })}

      <FileInput
        accept="image/jpeg,image/png,image/webp"
        ref={fileInputRef}
        onChange={onFileChange}
      />
    </div>
  )
}
