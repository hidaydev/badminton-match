import { useRef, useState } from 'react'
import { drawMatchPost, drawBracketRoundCover, drawPositionPost } from '../../utils/canvasPost'
import type { TournamentMatch, TournamentPair } from '../../utils/tournament'
import { QF_IDS, SF_IDS, FINAL_ID, THIRD_PLACE_ID } from '../../utils/tournament'
import { canvasToBlob, shareOrDownload } from '../../utils/share'
import { loadOverlayImages } from '../../utils/overlays'
import { useImageUploadMap } from '../../hooks/useImageUploadMap'
import Icon from '../../../components/Icon'
import ScoreModal from './ScoreModal'
import { IconButton } from '../../../components/Button'
import { Card } from '../../../components/Card'
import { Chip } from '../../../components/Chip'
import { EmptyState } from '../../../components/EmptyState'
import { FileInput } from '../../../components/Field'
import { t } from '../../../i18n'

type RoundFilter = 'all' | 'qf' | 'sf' | 'final'

interface BracketTabProps {
  pairs: TournamentPair[]
  matches: TournamentMatch[]
  canEdit: boolean
  onSetMatchScore: (matchId: string, scoreA: number, scoreB: number) => void
  onOpenModal: () => void
  isFetching: boolean
  refetch: () => Promise<unknown>
}

function KnockoutMatchCard({
  match,
  label,
  isFinal = false,
  getPairName,
  canEdit,
  onSelect,
  showPostIcon,
  hasPhoto,
  onUploadPhoto,
}: {
  match?: TournamentMatch
  label: string
  isFinal?: boolean
  getPairName: (id: string | null) => string
  canEdit: boolean
  onSelect: (match: TournamentMatch) => void
  showPostIcon?: boolean
  hasPhoto?: boolean
  onUploadPhoto?: () => void
}) {
  if (!match) return null
  const canEnter = canEdit && !!(match.pairAId && match.pairBId)
  const scored = match.scoreA !== null && match.scoreB !== null
  const aWon = scored && (match.scoreA ?? 0) > (match.scoreB ?? 0)
  const bWon = scored && (match.scoreB ?? 0) > (match.scoreA ?? 0)

  return (
    <Card
      variant="flush"
      radius="xl"
      className={isFinal ? 'border-accent/40' : undefined}
    >
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border-subtle bg-elevated/40">
        <span className={`text-xs font-mono font-medium ${isFinal ? 'text-accent' : 'text-fg-dim'}`}>
          {label}
        </span>
        {showPostIcon && (
          <div className="relative shrink-0">
            <button
              type="button"
              aria-label={`Upload photo for ${getPairName(match.pairAId)} vs ${getPairName(match.pairBId)}`}
              onClick={onUploadPhoto}
              className="w-7 h-7 rounded-lg bg-elevated border border-border flex items-center justify-center text-fg-dim hover:text-fg transition-colors hit44"
            >
              <Icon name="camera" size={14} />
            </button>
            {hasPhoto && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-success border border-surface" />
            )}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={() => canEnter && onSelect(match)}
        disabled={!canEnter}
        className="w-full min-h-11 text-left divide-y divide-border-subtle hover:bg-elevated/40 disabled:hover:bg-transparent transition-colors focus-ring"
      >
        <div className={`flex items-center justify-between gap-3 px-4 py-3 ${aWon ? 'border-l-2 border-l-accent bg-accent/5' : ''}`}>
          <span className={`min-w-0 truncate text-sm ${aWon ? 'font-semibold text-fg' : scored ? 'text-fg-dim' : 'font-medium text-fg'}`}>
            {getPairName(match.pairAId)}
          </span>
          <span className={`font-mono text-sm tabular-nums shrink-0 ${aWon ? 'font-bold text-accent' : 'text-fg-dim'}`}>
            {scored ? match.scoreA : '–'}
          </span>
        </div>
        <div className={`flex items-center justify-between gap-3 px-4 py-3 ${bWon ? 'border-l-2 border-l-accent bg-accent/5' : ''}`}>
          <span className={`min-w-0 truncate text-sm ${bWon ? 'font-semibold text-fg' : scored ? 'text-fg-dim' : 'font-medium text-fg'}`}>
            {getPairName(match.pairBId)}
          </span>
          <span className={`font-mono text-sm tabular-nums shrink-0 ${bWon ? 'font-bold text-accent' : 'text-fg-dim'}`}>
            {scored ? match.scoreB : '–'}
          </span>
        </div>
      </button>
    </Card>
  )
}

const OVERLAY_PATHS = {
  logo: '/instagram-logo.png',
  badge: '/tournament-badge.png',
  chevrons: '/chevrons.png',
  sponsor: '/sponsor-logo.png',
  summaryBg: '/summary-bg.png',
} as const

type Overlays = Awaited<ReturnType<typeof loadOverlayImages>>

export default function BracketTab({ pairs, matches, canEdit, onSetMatchScore, onOpenModal, isFetching, refetch }: BracketTabProps) {
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null)
  const [roundFilter, setRoundFilter] = useState<RoundFilter>('all')
  const [postModeRounds, setPostModeRounds] = useState<Record<string, boolean>>({})
  const [exporting, setExporting] = useState(false)
  const { images: bracketPhotos, fileInputRef: bracketFileInputRef, openUpload: openBracketUpload, onFileChange: onBracketFileChange } = useImageUploadMap()

  const overlaysPromise = useRef<Promise<Overlays> | null>(null)
  const { images: podiumPhotos, fileInputRef: podiumFileInputRef, openUpload: openPodiumUpload, onFileChange: onPodiumFileChange } = useImageUploadMap()

  /** Export-only artwork (≈2 MB) loads on the first export, not when the tab opens. */
  const ensureOverlays = () => {
    overlaysPromise.current ??= loadOverlayImages(OVERLAY_PATHS)
    return overlaysPromise.current
  }

  const activeMatch = activeMatchId ? (matches.find((m) => m.id === activeMatchId) ?? null) : null

  const handleSelect = (match: TournamentMatch) => {
    onOpenModal()
    setActiveMatchId(match.id)
  }

  const getPairName = (id: string | null) =>
    id ? (pairs.find((p) => p.id === id)?.name ?? id) : 'TBD'
  const get = (id: string) => matches.find((m) => m.id === id)

  const [qf1, qf2, qf3, qf4] = QF_IDS.map(get)
  const [sf1, sf2] = SF_IDS.map(get)
  const final = get(FINAL_ID); const third = get(THIRD_PLACE_ID)

  /** Factory for the per-match photo upload handler, avoiding 8 identical inline closures. */
  const openUpload = (matchId: string) => () => openBracketUpload(matchId)

  if (!qf1) {
    return (
      <Card radius="xl">
        <EmptyState
          title={t('legacy.bracket.empty')}
          icon={<Icon name="tournament" size={40} />}
        />
      </Card>
    )
  }

  const winner = (m?: TournamentMatch) =>
    m?.scoreA != null && m?.scoreB != null
      ? getPairName(m.scoreA > m.scoreB ? m.pairAId : m.pairBId)
      : null
  const loser = (m?: TournamentMatch) =>
    m?.scoreA != null && m?.scoreB != null
      ? getPairName(m.scoreA < m.scoreB ? m.pairAId : m.pairBId)
      : null

  const bracketSubtitle = (matchId: string): string => {
    const map: Record<string, string> = {
      [QF_IDS[0]]: 'QUARTERFINAL · QF 1',
      [QF_IDS[1]]: 'QUARTERFINAL · QF 2',
      [QF_IDS[2]]: 'QUARTERFINAL · QF 3',
      [QF_IDS[3]]: 'QUARTERFINAL · QF 4',
      [SF_IDS[0]]: 'SEMIFINAL · SF 1',
      [SF_IDS[1]]: 'SEMIFINAL · SF 2',
      [FINAL_ID]: 'FINAL',
      [THIRD_PLACE_ID]: '3RD PLACE',
    }
    return map[matchId] ?? matchId.toUpperCase()
  }

  const handleDownloadPosition = async (pos: string, positionLabel: string, name: string) => {
    const photo = podiumPhotos[pos]
    if (!photo || exporting) return
    setExporting(true)
    try {
      const ov = await ensureOverlays()
      const c = document.createElement('canvas')
      drawPositionPost({ canvas: c, photo, positionLabel, name, logo: ov.logo, chevrons: ov.chevrons, sponsor: ov.sponsor, badge: ov.badge })
      const blob = await canvasToBlob(c)
      if (!blob) return
      const file = new File([blob], `bracket-${pos}.jpg`, { type: 'image/jpeg' })
      await shareOrDownload([file], positionLabel)
    } finally {
      setExporting(false)
    }
  }

  const handleDownloadRound = async (roundMatchIds: readonly string[], roundTitle: string) => {
    if (exporting) return
    setExporting(true)
    try {
      const roundSlug = roundTitle.toLowerCase().replace(/\s+/g, '-')
      const files: File[] = []
      const ov = await ensureOverlays()

      // Cover card — always included
      const coverRows = roundMatchIds.map(id => {
        const m = matches.find(x => x.id === id)
        return {
          label: bracketSubtitle(id),
          nameA: getPairName(m?.pairAId ?? null),
          nameB: getPairName(m?.pairBId ?? null),
          scoreA: m?.scoreA ?? null,
          scoreB: m?.scoreB ?? null,
        }
      })
      const coverCanvas = document.createElement('canvas')
      drawBracketRoundCover({ canvas: coverCanvas, roundTitle, matchRows: coverRows, summaryBg: ov.summaryBg, logo: ov.logo, sponsor: ov.sponsor })
      const coverBlob = await canvasToBlob(coverCanvas)
      if (coverBlob) files.push(new File([coverBlob], `bracket-${roundSlug}-cover.jpg`, { type: 'image/jpeg' }))

      // Per-match photo posts
      for (const id of roundMatchIds) {
        const photo = bracketPhotos[id]
        const match = matches.find(m => m.id === id)
        if (!photo || !match) continue
        const c = document.createElement('canvas')
        drawMatchPost({
          canvas: c,
          photo,
          pairAName: getPairName(match.pairAId),
          pairBName: getPairName(match.pairBId),
          scoreA: match.scoreA,
          scoreB: match.scoreB,
          subtitle: bracketSubtitle(id),
          logo: ov.logo,
          badge: ov.badge,
          chevrons: ov.chevrons,
          sponsor: ov.sponsor,
        })
        const blob = await canvasToBlob(c)
        if (blob) files.push(new File([blob], `bracket-${id}.jpg`, { type: 'image/jpeg' }))
      }

      if (files.length === 0) return
      await shareOrDownload(files, 'Bracket Photos')
    } finally {
      setExporting(false)
    }
  }

  const visibleRounds = [
    {
      id: 'qf' as const,
      title: t('bracket.qf'),
      ariaLabel: 'Download QF posts',
      downloadTitle: 'QUARTERFINAL',
      matchIds: QF_IDS,
      items: [
        { match: qf1, label: 'QF 1 · A1 vs B2', id: QF_IDS[0], isFinal: false },
        { match: qf2, label: 'QF 2 · C2 vs D1', id: QF_IDS[1], isFinal: false },
        { match: qf3, label: 'QF 3 · C1 vs D2', id: QF_IDS[2], isFinal: false },
        { match: qf4, label: 'QF 4 · A2 vs B1', id: QF_IDS[3], isFinal: false },
      ],
    },
    {
      id: 'sf' as const,
      title: t('bracket.sf'),
      ariaLabel: 'Download SF posts',
      downloadTitle: 'SEMIFINAL',
      matchIds: SF_IDS,
      items: [
        { match: sf1, label: 'SEMI 1', id: SF_IDS[0], isFinal: false },
        { match: sf2, label: 'SEMI 2', id: SF_IDS[1], isFinal: false },
      ],
    },
    {
      id: 'final' as const,
      title: t('bracket.final'),
      ariaLabel: 'Download Final posts',
      downloadTitle: 'FINAL',
      matchIds: [FINAL_ID, THIRD_PLACE_ID] as readonly string[],
      items: [
        { match: final, label: 'FINAL', id: FINAL_ID, isFinal: true },
        { match: third, label: '3RD PLACE', id: THIRD_PLACE_ID, isFinal: false },
      ],
    },
  ].filter((r) => roundFilter === 'all' || r.id === roundFilter)

  return (
    <div className="flex flex-col gap-4">
      {/* FigCraft 06.4: Round filter chips (mobile-native vertical knockout cards) */}
      <div className="flex flex-wrap gap-1.5">
        <Chip selected={roundFilter === 'all'} onClick={() => setRoundFilter('all')}>
          {t('bracket.allRounds')}
        </Chip>
        <Chip selected={roundFilter === 'qf'} onClick={() => setRoundFilter('qf')}>
          {t('bracket.qf')}
        </Chip>
        <Chip selected={roundFilter === 'sf'} onClick={() => setRoundFilter('sf')}>
          {t('bracket.sf')}
        </Chip>
        <Chip selected={roundFilter === 'final'} onClick={() => setRoundFilter('final')}>
          {t('bracket.final')}
        </Chip>
      </div>

      {/* Vertical knockout sections */}
      {visibleRounds.map((round) => (
        <section key={round.id} className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-medium text-fg-dim">{round.title}</h3>
            <div className="flex items-center gap-2">
              <IconButton
                size="sm"
                variant={postModeRounds[round.id] ? 'primary' : 'secondary'}
                label={`Photo mode for ${round.title}`}
                aria-pressed={postModeRounds[round.id] === true}
                onClick={() => setPostModeRounds((prev) => ({ ...prev, [round.id]: !prev[round.id] }))}
              >
                <Icon name="camera" size={14} />
              </IconButton>
              {postModeRounds[round.id] && round.matchIds.some((id) => bracketPhotos[id]) && (
                <button
                  type="button"
                  aria-label={round.ariaLabel}
                  disabled={exporting}
                  onClick={() => void handleDownloadRound(round.matchIds, round.downloadTitle)}
                  className="w-8 h-8 rounded-lg bg-accent text-ground flex items-center justify-center hover:brightness-105 disabled-dim disabled:cursor-not-allowed focus-ring hit44"
                >
                  <Icon name="download-tray" size={14} />
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {round.items.map((item) => (
              <KnockoutMatchCard
                key={item.id}
                match={item.match}
                label={item.label}
                isFinal={item.isFinal}
                getPairName={getPairName}
                canEdit={canEdit}
                onSelect={handleSelect}
                showPostIcon={postModeRounds[round.id]}
                hasPhoto={!!bracketPhotos[item.id]}
                onUploadPhoto={openUpload(item.id)}
              />
            ))}
          </div>
        </section>
      ))}

      {/* Minimalist Podium classification card — zero neon glows */}
      {(() => {
        const championName = winner(final) ?? 'TBD'
        const runnerUpName = loser(final) ?? 'TBD'
        const thirdName = winner(third) ?? 'TBD'
        const positions = [
          { pos: 'champion', rank: '1', label: 'Champion', positionLabel: 'WINNER', name: championName, isChamp: true },
          { pos: 'runner-up', rank: '2', label: 'Runner-up', positionLabel: 'RUNNER UP', name: runnerUpName, isChamp: false },
          { pos: 'third', rank: '3', label: '3rd Place', positionLabel: '3RD PLACE', name: thirdName, isChamp: false },
        ]
        return (
          <Card variant="flush" radius="xl" className="border-accent/30">
            <div className="px-4 py-2.5 border-b border-border-subtle flex items-center gap-2">
              <Icon name="tournament" size={15} className="text-accent shrink-0" />
              <span className="text-xs font-medium text-fg-dim">{t('tournament.champion')}</span>
            </div>
            <div className="divide-y divide-border-subtle">
              {positions.map(({ pos, rank, label, positionLabel, name, isChamp }) => (
                <div key={pos} className={`flex items-center justify-between gap-3 px-4 py-3 ${isChamp ? 'bg-accent/5' : ''}`}>
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`w-6 text-center font-mono text-sm font-bold tabular-nums shrink-0 ${isChamp ? 'text-accent' : 'text-fg-dim'}`}>
                      #{rank}
                    </span>
                    <div className="min-w-0">
                      <p className={`text-sm truncate ${isChamp ? 'font-bold text-fg' : 'font-medium text-fg'}`}>
                        {name}
                      </p>
                      <p className="text-2xs text-fg-dim">{label}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <IconButton
                      size="sm"
                      variant={podiumPhotos[pos] ? 'primary' : 'secondary'}
                      label={`Photo mode for ${label}`}
                      aria-pressed={podiumPhotos[pos] !== undefined}
                      onClick={() => openPodiumUpload(pos)}
                    >
                      <Icon name="camera" size={14} />
                    </IconButton>
                    {podiumPhotos[pos] && (
                      <button
                        type="button"
                        aria-label={`Download ${label}`}
                        disabled={exporting}
                        onClick={() => void handleDownloadPosition(pos, positionLabel, name)}
                        className="w-8 h-8 rounded-lg bg-accent text-ground flex items-center justify-center hover:brightness-105 disabled-dim disabled:cursor-not-allowed focus-ring hit44"
                      >
                        <Icon name="download-tray" size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )
      })()}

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
      <FileInput ref={bracketFileInputRef} accept="image/*" onChange={onBracketFileChange} />
      <FileInput ref={podiumFileInputRef} accept="image/*" onChange={onPodiumFileChange} />
    </div>
  )
}
