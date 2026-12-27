import { useState, useEffect } from 'react'
import { Card } from '../../../components/Card'
import { Chip } from '../../../components/Chip'
import { computeGroupStandings, GROUP_IDS } from '../../utils/tournament'
import { GROUP_COURTS } from '../../config/tournament'
import type { GroupId, TournamentMatch, TournamentPair } from '../../utils/tournament'
import { useImageUploadMap } from '../../hooks/useImageUploadMap'
import Icon from '../../../components/Icon'
import ScoreModal from './ScoreModal'
import { drawMatchPost, drawGroupSummary } from '../../utils/canvasPost'
import { canvasToBlob, shareOrDownload } from '../../utils/share'
import { loadOverlayImages } from '../../utils/overlays'
import { t } from '../../../i18n'
import { StandingsTable } from '../../../components/StandingsTable'
import { FileInput } from '../../../components/Field'

interface GroupMatchesProps {
  pairs: TournamentPair[]
  groups: Record<GroupId, string[]>
  matches: TournamentMatch[]
  canEdit: boolean
  onSetMatchScore: (matchId: string, scoreA: number, scoreB: number) => void
  onOpenModal: () => void
  isFetching: boolean
  refetch: () => Promise<unknown>
}

export default function GroupMatches({ pairs, groups, matches, canEdit, onSetMatchScore, onOpenModal, isFetching, refetch }: GroupMatchesProps) {
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null)
  const activeMatch = activeMatchId ? (matches.find((m) => m.id === activeMatchId) ?? null) : null
  const [postModeGroups, setPostModeGroups] = useState<Record<string, boolean>>({})
  const [exporting, setExporting] = useState(false)
  const { images: matchPhotos, fileInputRef: matchFileInputRef, openUpload: openMatchUpload, onFileChange: onMatchFileChange } = useImageUploadMap()

  const [overlays, setOverlays] = useState<{ logo?: HTMLImageElement; badge?: HTMLImageElement; storyBg?: HTMLImageElement; summaryBg?: HTMLImageElement; chevrons?: HTMLImageElement; sponsor?: HTMLImageElement }>({})
  const [overlayError, setOverlayError] = useState(false)

  useEffect(() => {
    let active = true
    loadOverlayImages({
      logo: '/instagram-logo.png',
      badge: '/tournament-badge.png',
      storyBg: '/story-bg.png',
      summaryBg: '/summary-bg.png',
      chevrons: '/chevrons.png',
      sponsor: '/sponsor-logo.png',
    })
      .then((loaded) => {
        if (active) setOverlays(loaded)
      })
      .catch(() => {
        // A missing file leaves the overlays empty: the post still exports,
        // without its artwork. Say so instead of losing it silently.
        if (active) setOverlayError(true)
      })
    return () => {
      active = false
    }
  }, [])

  const getPairName = (id: string | null) =>
    id ? (pairs.find((p) => p.id === id)?.name ?? id) : 'TBD'

  const handleDownloadGroup = async (
    g: GroupId,
    groupMatches: TournamentMatch[],
    pairIds: string[],
    allMatches: TournamentMatch[],
  ) => {
    if (exporting) return
    setExporting(true)
    try {
      const groupSlug = `group-${g.toLowerCase()}`

      const files: File[] = []

      // Generate match posts for matches with photos
      let matchIndex = 1
      for (const m of groupMatches) {
        const photo = matchPhotos[m.id]
        if (!photo || m.scoreA === null || m.scoreB === null) { matchIndex++; continue }
        const matchCanvas = document.createElement('canvas')
        drawMatchPost({
          canvas: matchCanvas,
          photo,
          pairAName: getPairName(m.pairAId),
          pairBName: getPairName(m.pairBId),
          scoreA: m.scoreA,
          scoreB: m.scoreB,
          subtitle: `GROUP ${g} · MATCH ${matchIndex}`,
          logo: overlays.logo,
          badge: overlays.badge,
          chevrons: overlays.chevrons,
          sponsor: overlays.sponsor,
        })
        const matchBlob = await canvasToBlob(matchCanvas)
        if (matchBlob) files.push(new File([matchBlob], `${groupSlug}-match-${matchIndex}.jpg`, { type: 'image/jpeg' }))
        matchIndex++
      }

      // Generate group summary
      const standings = computeGroupStandings(g, pairIds, allMatches)
      const summaryCanvas = document.createElement('canvas')
      drawGroupSummary({ canvas: summaryCanvas, groupId: g, standings, getPairName, summaryBg: overlays.summaryBg, sponsor: overlays.sponsor, logo: overlays.logo })
      const summaryBlob = await canvasToBlob(summaryCanvas)
      if (summaryBlob) files.push(new File([summaryBlob], `${groupSlug}-summary.jpg`, { type: 'image/jpeg' }))

      if (files.length === 0) return
      await shareOrDownload(files, `Group ${g} Photos`)
    } finally {
      setExporting(false)
    }
  }

  const [selectedGroup, setSelectedGroup] = useState<'all' | GroupId>('all')
  const visibleGroups = selectedGroup === 'all' ? GROUP_IDS : [selectedGroup]

  return (
    <div className="flex flex-col gap-4">
      {overlayError && (
        <p role="status" className="text-xs text-error">
          {t('tournament.error.overlays')}
        </p>
      )}
      <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 -my-0.5 no-scrollbar text-xs">
        <Chip
          variant="pill"
          size="sm"
          selected={selectedGroup === 'all'}
          onClick={() => setSelectedGroup('all')}
          className="shrink-0"
        >
          {t('tournament.allGroups')}
        </Chip>
        {GROUP_IDS.map((g) => (
          <Chip
            key={g}
            variant="pill"
            size="sm"
            selected={selectedGroup === g}
            onClick={() => setSelectedGroup(g)}
            className="shrink-0"
          >
            {t('legacy.group.label', { group: g })}
          </Chip>
        ))}
      </div>
      {visibleGroups.map((g) => {
        const groupMatches = matches.filter((m) => m.phase === 'group' && m.groupId === g)
        const standings = computeGroupStandings(g, groups[g], matches)

        return (
          <Card variant="flush" radius="xl" key={g} className="shadow-xs">
            {/* Group header */}
            <div className="px-4 py-2 flex justify-between items-center border-b border-border-subtle">
              <span className="text-accent font-bold text-sm">{t('legacy.group.label', { group: g })}</span>
              <div className="flex items-center gap-3">
                <span className="text-accent/80 text-xs font-mono tabular-nums">{t('wizard.generate.court', { court: GROUP_COURTS[g] })}</span>
                <button
                  type="button"
                  aria-label={`Photo mode for group ${g}`}
                  aria-pressed={postModeGroups[g] === true}
                  onClick={() => setPostModeGroups(prev => ({ ...prev, [g]: !prev[g] }))}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors focus-ring hit44 ${
                    postModeGroups[g]
                      ? 'bg-accent text-ground active:bg-accent/80'
                      : 'bg-elevated border border-border text-fg hover:bg-border/60'
                  }`}
                >
                  <Icon name="camera" size={15} strokeWidth={2.2} />
                </button>
              </div>
            </div>

            {/* Match rows — v4.1 2-line stacked pair grid (zero pair truncation!) */}
            <div className="divide-y divide-border-subtle">
              {groupMatches.map((m) => {
                const pairA = getPairName(m.pairAId)
                const pairB = getPairName(m.pairBId)
                const aParts = pairA.split(/\s*&\s*/)
                const bParts = pairB.split(/\s*&\s*/)
                const aWon = m.scoreA !== null && m.scoreB !== null && m.scoreA > m.scoreB
                const bWon = m.scoreA !== null && m.scoreB !== null && m.scoreB > m.scoreA
                return (
                <div key={m.id} className="relative flex items-center divide-y-0">
                  <button
                    type="button"
                    onClick={() => { onOpenModal(); setActiveMatchId(m.id) }}
                    disabled={!canEdit}
                    className="flex-1 min-h-11 flex flex-col px-3.5 py-2.5 hover:bg-elevated/60 active:bg-elevated transition-colors gap-1 disabled:cursor-default disabled:hover:bg-transparent disabled:active:bg-transparent focus-ring"
                  >
                    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 w-full">
                      <div className="flex flex-col items-start min-w-0 text-left leading-snug">
                        {aParts.map((part, idx) => (
                          <span
                            key={idx}
                            className={`text-xs truncate max-w-full ${aWon ? 'font-semibold text-fg' : bWon ? 'text-fg-dim' : 'font-medium text-fg'}`}
                          >
                            {part}
                          </span>
                        ))}
                      </div>
                      <span className="inline-flex items-center justify-center text-xs font-mono shrink-0 w-16 h-7 bg-elevated border border-border rounded-lg tabular-nums">
                        {m.scoreA !== null && m.scoreB !== null ? (
                          <span>
                            <span className={aWon ? 'font-bold text-fg' : 'text-fg-dim'}>{m.scoreA}</span>
                            <span className="text-fg-dim">–</span>
                            <span className={bWon ? 'font-bold text-fg' : 'text-fg-dim'}>{m.scoreB}</span>
                          </span>
                        ) : (
                          <span className="text-fg-dim">—</span>
                        )}
                      </span>
                      <div className="flex flex-col items-end min-w-0 text-right leading-snug">
                        {bParts.map((part, idx) => (
                          <span
                            key={idx}
                            className={`text-xs truncate max-w-full ${bWon ? 'font-semibold text-fg' : aWon ? 'text-fg-dim' : 'font-medium text-fg'}`}
                          >
                            {part}
                          </span>
                        ))}
                      </div>
                    </div>
                    {m.picName && (
                      <span className="text-2xs text-fg-dim leading-none text-center w-full">{m.picName}</span>
                    )}
                  </button>

                  {postModeGroups[g] && (
                    <div className="relative pl-2 pr-3 shrink-0">
                      <button
                        type="button"
                        aria-label={`Upload photo for match ${getPairName(m.pairAId)} vs ${getPairName(m.pairBId)}`}
                        onClick={() => openMatchUpload(m.id)}
                        className="w-8 h-8 rounded-full bg-elevated border border-border text-fg hover:bg-border/60 flex items-center justify-center transition-colors focus-ring hit44"
                      >
                        <Icon name="camera" size={13} strokeWidth={2.2} />
                      </button>
                      {matchPhotos[m.id] && (
                        <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-success border border-surface" />
                      )}
                    </div>
                  )}
                </div>
                )
              })}
            </div>

            {/* Download bar */}
            {postModeGroups[g] && (
              <div className="px-4 py-2.5 flex items-center justify-between bg-elevated/50 border-t border-border-subtle">
                <span className="text-xs font-mono tabular-nums text-fg-dim">
                  {t('legacy.group.photoCount', { done: Object.keys(matchPhotos).filter(id => groupMatches.some(m => m.id === id)).length, total: groupMatches.length })}</span>
                <button
                  type="button"
                  disabled={exporting}
                  aria-label={`Download posts for Group ${g}`}
                  onClick={() => void handleDownloadGroup(g, groupMatches, groups[g], matches)}
                  className="w-8 h-8 rounded-full bg-accent text-ground flex items-center justify-center active:bg-accent/80 disabled-dim disabled:cursor-not-allowed focus-ring hit44"
                >
                  <Icon name="download-tray" size={15} />
                </button>
              </div>
            )}

            {/* Mini standings */}
            <div className="border-t border-border-subtle px-4 py-2">
              <StandingsTable
                layout="compact"
                labels={{ wins: 'W', losses: 'L' }}
                rows={standings.map((row, i) => ({
                  key: row.pairId,
                  name: getPairName(row.pairId),
                  wins: row.wins,
                  losses: row.losses,
                  diff: row.diff,
                  highlighted: i < 2,
                }))}
              />
            </div>
          </Card>
        )
      })}

      <FileInput
        accept="image/jpeg,image/png,image/webp"
        ref={matchFileInputRef}
        onChange={onMatchFileChange}
      />

      {activeMatch && (
        <ScoreModal
          key={`${activeMatch.id}:${activeMatch.scoreA ?? 'na'}:${activeMatch.scoreB ?? 'na'}:${isFetching ? 'loading' : 'ready'}`}
          match={activeMatch}
          pairAName={getPairName(activeMatch.pairAId)}
          pairBName={getPairName(activeMatch.pairBId)}
          onConfirm={(a, b) => { onSetMatchScore(activeMatch.id, a, b); setActiveMatchId(null) }}
          onClose={() => setActiveMatchId(null)}
          isFetching={isFetching}
          refetch={refetch}
        />
      )}
    </div>
  )
}
