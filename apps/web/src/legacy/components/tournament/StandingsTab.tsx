import { useMemo } from 'react'
import { computeGroupStandings, GROUP_IDS, QF_IDS, FINAL_ID, THIRD_PLACE_ID } from '../../utils/tournament'
import type { TournamentMatch, TournamentPair, GroupId } from '../../utils/tournament'
import { Card } from '../../../components/Card'
import { EmptyState } from '../../../components/EmptyState'
import Icon from '../../../components/Icon'
import { StandingsTable } from '../../../components/StandingsTable'
import { t } from '../../../i18n'
import ChampionCard from './ChampionCard'

const STAGE_LABEL = ['Champion', 'Runner-up', '3rd Place', '4th Place', 'QF Exit', 'Group Stage']

function stageRank(pairId: string, matches: TournamentMatch[]): number {
  const final = matches.find((m) => m.id === FINAL_ID)
  const third = matches.find((m) => m.id === THIRD_PLACE_ID)
  const w = (m?: TournamentMatch) =>
    m && m.scoreA != null && m.scoreB != null ? (m.scoreA > m.scoreB ? m.pairAId : m.pairBId) : null

  if (w(final) === pairId) return 0
  if (final?.pairAId === pairId || final?.pairBId === pairId) return 1
  if (w(third) === pairId) return 2
  if (third?.pairAId === pairId || third?.pairBId === pairId) return 3

  const qfIds: readonly string[] = QF_IDS
  if (matches.some((m) => qfIds.includes(m.id) && (m.pairAId === pairId || m.pairBId === pairId)))
    return 4

  return 5
}

interface StandingsTabProps {
  pairs: TournamentPair[]
  groups: Record<GroupId, string[]>
  matches: TournamentMatch[]
}

export default function StandingsTab({ pairs, groups, matches }: StandingsTabProps) {
  const getPairName = (id: string) => pairs.find((p) => p.id === id)?.name ?? id

  const allStandings = useMemo(
    () => GROUP_IDS.flatMap((g) => computeGroupStandings(g, groups[g], matches)),
    [groups, matches],
  )

  const totalRecord = useMemo(() => {
    const rec: Record<string, { wins: number; losses: number }> = {}
    for (const m of matches) {
      if (m.scoreA === null || m.scoreB === null || !m.pairAId || !m.pairBId) continue
      rec[m.pairAId] ??= { wins: 0, losses: 0 }
      rec[m.pairBId] ??= { wins: 0, losses: 0 }
      if (m.scoreA > m.scoreB) { rec[m.pairAId].wins++; rec[m.pairBId].losses++ }
      else { rec[m.pairBId].wins++; rec[m.pairAId].losses++ }
    }
    return rec
  }, [matches])

  const ranked = useMemo(
    () =>
      [...pairs].sort((a, b) => {
        const ra = stageRank(a.id, matches)
        const rb = stageRank(b.id, matches)
        if (ra !== rb) return ra - rb
        const sa = allStandings.find((s) => s.pairId === a.id)
        const sb = allStandings.find((s) => s.pairId === b.id)
        return (sb?.diff ?? 0) - (sa?.diff ?? 0)
      }),
    [pairs, matches, allStandings]
  )

  if (!matches.length) {
    return (
      <Card radius="xl">
        <EmptyState
          title={t('legacy.tournamentStandings.empty')}
          icon={<Icon name="ratings" size={32} />}
        />
      </Card>
    )
  }

  const champion = ranked[0]
  const hasChampion = champion !== undefined && stageRank(champion.id, matches) === 0
  const runnerUp = hasChampion ? ranked[1] : undefined
  const thirdPlace = hasChampion ? ranked[2] : undefined
  const champRecord = champion ? totalRecord[champion.id] : undefined

  return (
    <div className="flex flex-col gap-4">
      {/* FigCraft 06.6: Minimalist Champion Card — only once the Final is decided */}
      {hasChampion && (
        <ChampionCard
          label={t('tournament.champion')}
          name={getPairName(champion.id)}
          subtitle={
            champRecord
              ? `${t('legacy.ratingPlayer.wins', { wins: champRecord.wins })} – ${t('legacy.ratingPlayer.losses', { losses: champRecord.losses })}`
              : undefined
          }
        />
      )}

      {hasChampion && (runnerUp || thirdPlace) && (
        <div className="grid grid-cols-2 gap-2.5">
          {runnerUp && (
            <Card padding="sm" radius="xl" className="min-w-0 flex flex-col gap-0.5">
              <span className="text-2xs font-mono tabular-nums text-fg-dim">#2 · {STAGE_LABEL[1]}</span>
              <span className="text-sm font-semibold text-fg truncate">{getPairName(runnerUp.id)}</span>
            </Card>
          )}
          {thirdPlace && (
            <Card padding="sm" radius="xl" className="min-w-0 flex flex-col gap-0.5">
              <span className="text-2xs font-mono tabular-nums text-fg-dim">#3 · {STAGE_LABEL[2]}</span>
              <span className="text-sm font-semibold text-fg truncate">{getPairName(thirdPlace.id)}</span>
            </Card>
          )}
        </div>
      )}

      {/* Full ranking */}
      <Card variant="flush" radius="xl">
        <div className="px-4 py-2.5 border-b border-border-subtle text-xs text-fg-dim font-medium flex items-center justify-between">
          <span>{t('legacy.tournamentStandings.full')}</span>
        </div>
        <ol role="list">
          <StandingsTable
            layout="record"
            labels={{ wins: 'W', losses: 'L' }}
            rows={ranked.map((pair) => {
              const rec = totalRecord[pair.id] ?? { wins: 0, losses: 0 }
              return {
                key: pair.id,
                name: getPairName(pair.id),
                sublabel: STAGE_LABEL[Math.min(stageRank(pair.id, matches), 5)],
                wins: rec.wins,
                losses: rec.losses,
              }
            })}
          />
        </ol>
      </Card>
    </div>
  )
}
