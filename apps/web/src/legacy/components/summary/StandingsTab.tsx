import { useId, useState, useMemo } from 'react'
import AnnotatedPlayerName from '../AnnotatedPlayerName'
import type { Player, GameScore, ScheduleSlot } from '../../types'
import { computeStandings } from '../../utils/standings'
import { isPlaceholderName } from '../../utils/placeholders'
import { ordinal } from '../../utils/ordinal'
import { Card } from '../../../components/Card'
import { EmptyState } from '../../../components/EmptyState'
import { StandingsTable } from '../../../components/StandingsTable'
import PlayerMatchDetailSheet from './PlayerMatchDetailSheet'
import { t } from '../../../i18n'

// A stable object so the useMemo below stays valid on every render when the
// prop is empty.
const EMPTY_SKIPPED: Record<string, string[]> = {}

function NotPlayingList({
  absentList,
  placeholderList,
  className = '',
}: {
  absentList: Player[]
  placeholderList: Player[]
  className?: string
}) {
  const headingId = useId()
  if (absentList.length === 0 && placeholderList.length === 0) return null
  return (
    <div className={`flex flex-col gap-1.5 ${className}`.trim()}>
      <p className="text-xs font-medium text-fg-dim px-1" id={headingId}>
        {t('legacy.summaryStandings.notPlaying')}
      </p>
      <Card variant="flush" radius="xl">
        <ul role="list" aria-labelledby={headingId} className="divide-y divide-border-subtle">
          {absentList.map(p => (
            <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
              <span className="min-w-0 break-words text-sm font-medium text-fg-dim line-through">
                <AnnotatedPlayerName name={p.name} className="break-words" />
              </span>
              <span className="text-2xs font-mono text-fg-dim shrink-0">{t('session.absent')}</span>
            </li>
          ))}
          {placeholderList.map(p => (
            <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
              <span className="min-w-0 break-words text-sm font-medium text-fg-dim">
                <AnnotatedPlayerName name={p.name} className="break-words" />
              </span>
              <span className="text-2xs font-mono text-fg-dim shrink-0">{t('wizard.players.tbd')}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}

interface StandingsTabProps {
  players: Player[]
  schedule: ScheduleSlot[]
  gameScores: Record<string, GameScore>
  playedGames: string[]
  absentPlayerIds: string[]
  skippedPlayers?: Record<string, string[]>
  courtNames?: string[]
  /** A guest reads the board: no row opens the match sheet. */
  interactive?: boolean
}

export default function StandingsTab({
  players,
  schedule,
  gameScores,
  playedGames,
  absentPlayerIds,
  skippedPlayers = EMPTY_SKIPPED,
  courtNames,
  interactive = true,
}: StandingsTabProps) {
  const { absentList, placeholderList, voidPlayerIds, standings } = useMemo(() => {
    const absentList = players.filter(p => absentPlayerIds.includes(p.id))
    const placeholderList = players.filter(p => isPlaceholderName(p.name))
    // VOID = absent + placeholder (a game containing either is not tallied)
    const voidPlayerIds = [...absentPlayerIds, ...placeholderList.map(p => p.id)]
    const standings = computeStandings(
      players.filter(p => !absentPlayerIds.includes(p.id) && !isPlaceholderName(p.name)),
      schedule,
      gameScores,
      voidPlayerIds,
      skippedPlayers,
      playedGames,
    )
    return { absentList, placeholderList, voidPlayerIds, standings }
  }, [players, absentPlayerIds, schedule, gameScores, skippedPlayers, playedGames])

  const [selectedPlayer, setSelectedPlayer] = useState<{ standing: (typeof standings)[number]; rank: number } | null>(null)
  const hasScores = Object.keys(gameScores).length > 0

  if (!hasScores) {
    return (
      <div className="flex flex-col gap-4">
        <Card radius="xl">
          <EmptyState title={t('legacy.summaryStandings.empty')} />
        </Card>
        <NotPlayingList absentList={absentList} placeholderList={placeholderList} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Tiebreaker order strip + active/absent count */}
      <div className="flex items-center justify-between gap-2 px-1 text-2xs text-fg-dim">
        <span className="font-mono tabular-nums">
          {standings.length} {t('nav.players').toLowerCase()}
          {absentList.length > 0 ? ` · ${absentList.length} ${t('session.absent').toLowerCase()}` : ''}
        </span>
        <div className="flex items-center gap-1">
          <span>{t('legacy.summaryStandings.rankedBy')}</span>
          <span className="font-semibold text-fg">{t('legacy.summaryStandings.wl')}</span>
          <span>›</span>
          <span className="font-semibold text-fg">{t('classic.column.diff')}</span>
          <span>›</span>
          <span className="font-semibold text-fg">{t('team.column.points')}</span>
          <span>›</span>
          <span className="font-semibold text-fg">{t('legacy.summaryStandings.az')}</span>
        </div>
      </div>
      <StandingsTable
        rows={standings.map((s, i) => ({
          key: s.player.id,
          rank: ordinal(i + 1),
          name: <AnnotatedPlayerName name={s.player.name} />,
          wins: s.wins,
          losses: s.losses,
          diff: s.diff,
          pointsFor: s.pointsFor,
          onSelect: interactive ? () => setSelectedPlayer({ standing: s, rank: i + 1 }) : undefined,
        }))}
        labels={{ name: 'Name', winsLosses: 'W-L', diff: 'Diff', points: 'Pts' }}
      />
      <NotPlayingList absentList={absentList} placeholderList={placeholderList} className="pt-2" />
      {interactive && (
        <PlayerMatchDetailSheet
          player={selectedPlayer?.standing ?? null}
          rank={selectedPlayer?.rank ?? 1}
          schedule={schedule}
          gameScores={gameScores}
          players={players}
          courtNames={courtNames}
          voidPlayerIds={voidPlayerIds}
          skippedPlayers={skippedPlayers}
          onClose={() => setSelectedPlayer(null)}
        />
      )}
    </div>
  )
}
