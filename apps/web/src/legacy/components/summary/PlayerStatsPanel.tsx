import AnnotatedPlayerName from '../AnnotatedPlayerName'
import type { Player, ScheduleSlot } from '../../types'
import { PLAYERS_PER_GAME } from '../../types'
import { computePlayerStats } from '../../utils/playerStats'
import { HIGHLIGHTED_PLAYERS, TEAM_HIGHLIGHTS, TEAM_HIGHLIGHT_ENABLED } from '../../config/teamHighlights'
import { Card } from '../../../components/Card'
import { t } from '../../../i18n'

interface GeneratedPlayerStatsProps {
  schedule: ScheduleSlot[]
  playerMap: Map<string, Player>
}

// Shared by the generate page (ScheduleView) and the non-standalone summary
// branch: plays/sit/P/O breakdown with target-plays highlighting.
export function GeneratedPlayerStats({ schedule, playerMap }: GeneratedPlayerStatsProps) {
  const players = [...playerMap.values()]
  if (players.length === 0 || schedule.length === 0) return null

  const { playCount, sitCount, partnerWith, facedBy } = computePlayerStats(schedule, players.map(p => p.id))

  const idealPlays = (schedule.length * PLAYERS_PER_GAME) / players.length

  return (
    <Card padding="md" radius="xl" className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-fg-dim">{t('legacy.playerStats.title')}</span>
        <span className="text-2xs font-mono text-fg-dim tabular-nums">{t('legacy.playerStats.targetPlays', { plays: idealPlays.toFixed(1) })}</span>
      </div>
      <div className="divide-y divide-border-subtle/50">
        {players
          .sort((a, b) => (playCount[b.id] ?? 0) - (playCount[a.id] ?? 0))
          .map((p) => {
            const plays = playCount[p.id] ?? 0
            const sits = sitCount[p.id] ?? 0
            const partners = Object.keys(partnerWith[p.id] ?? {}).length
            const opponents = Object.keys(facedBy[p.id] ?? {}).length
            const over = plays > Math.ceil(idealPlays)
            const under = plays < Math.floor(idealPlays)
            return (
              <div key={p.id} className="flex items-center gap-2 py-1.5">
                <span className="text-xs font-medium text-fg flex-1 min-w-0 break-words"><AnnotatedPlayerName name={p.name} /></span>
                <span className={`text-xs font-mono font-bold w-8 text-right tabular-nums shrink-0 ${over ? 'text-warning' : under ? 'text-info' : 'text-success'}`}>
                  {plays}×
                </span>
                <span className="text-2xs font-mono text-fg-dim tabular-nums shrink-0">
                  {t('legacy.playerStats.counts', { sits: sits, partners: partners, opponents: opponents })}
                </span>
              </div>
            )
          })}
      </div>
      <p className="text-2xs text-fg-dim">{t('legacy.playerStats.legend')}</p>
    </Card>
  )
}

interface PlayerStatsPanelProps {
  schedule: ScheduleSlot[]
  playerMap: Map<string, Player>
  absentPlayers: string[]
  standalone: boolean
  highlightedPlayerId?: string | null
  onSelectPlayer?: (id: string) => void
}

export default function PlayerStatsPanel({
  schedule,
  playerMap,
  absentPlayers,
  standalone,
  highlightedPlayerId,
  onSelectPlayer,
}: PlayerStatsPanelProps) {
  const absentSet = new Set(absentPlayers)

  if (standalone) {
    // Published session: include ALL players from schedule (not just playerMap)
    const schedulePlayerIds = new Set<string>()
    for (const g of schedule) {
      for (const id of [...g.teamA, ...g.teamB]) schedulePlayerIds.add(id)
    }
    const allPlayerIds = [...new Set([...playerMap.keys(), ...schedulePlayerIds])]
    if (allPlayerIds.length === 0 || schedule.length === 0) return null

    const playCount: Record<string, number> = Object.fromEntries(allPlayerIds.map(id => [id, 0]))
    for (const g of schedule) {
      for (const id of [...g.teamA, ...g.teamB]) playCount[id]++
    }

    // Sort: non-absent by play count desc, then absent at bottom
    const sorted = allPlayerIds.sort((a, b) => {
      const aAbsent = absentSet.has(a) ? 1 : 0
      const bAbsent = absentSet.has(b) ? 1 : 0
      if (aAbsent !== bAbsent) return aAbsent - bAbsent
      return (playCount[b] ?? 0) - (playCount[a] ?? 0)
    })

    return (
      <Card padding="md" radius="xl" className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-fg-dim">{t('legacy.playerStats.title')}</span>
          <span className="text-2xs text-fg-dim">{t('legacy.playerStats.tapHint')}</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {sorted.map((id) => {
            const p = playerMap.get(id)
            const name = p?.name ?? id
            const plays = playCount[id] ?? 0
            const isAbsent = absentSet.has(id)
            const isSelected = highlightedPlayerId === id
            const isDimmed = highlightedPlayerId && !isSelected
            const teamKey = TEAM_HIGHLIGHT_ENABLED ? HIGHLIGHTED_PLAYERS[name] : undefined
            const teamTheme = teamKey ? TEAM_HIGHLIGHTS[teamKey] : null
            const selectedStyle = isSelected && teamTheme
              ? { backgroundColor: `${teamTheme.color}18`, outline: `1px solid ${teamTheme.color}80` }
              : undefined
            return (
              <button
                key={id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectPlayer?.(id)}
                className={`min-h-11 flex items-center justify-between gap-2 min-w-0 rounded-lg border px-2.5 py-1.5 text-left transition-colors focus-ring ${
                  isSelected && !teamTheme
                    ? 'bg-accent/12 border-accent/40'
                    : 'border-border-subtle bg-elevated/40 hover:bg-elevated active:bg-elevated'
                } ${isAbsent || isDimmed ? 'opacity-40' : ''}`}
                style={selectedStyle}
              >
                <span className={`min-w-0 flex-1 inline-flex items-center gap-1 text-xs ${isAbsent ? 'text-fg-dim line-through' : isSelected && !teamTheme ? 'text-accent font-semibold' : 'text-fg'}`}
                  style={isSelected && teamTheme ? { color: teamTheme.color } : undefined}>
                  <AnnotatedPlayerName name={name} className="min-w-0 break-words" />
                  {teamTheme && <img src={teamTheme.logo} alt="" style={{ width: teamKey === 'Green Grove' ? 18 : 15, height: teamKey === 'Green Grove' ? 18 : 15, objectFit: 'contain', flexShrink: 0 }} />}
                </span>
                {isAbsent && <span className="text-meta font-mono text-fg-dim bg-elevated rounded-lg px-1 py-0.5 shrink-0">{t('session.absent')}</span>}
                <span className={`text-xs font-mono font-semibold shrink-0 tabular-nums ${isAbsent ? 'text-fg-dim' : isSelected && !teamTheme ? 'text-accent' : 'text-fg-dim'}`}
                  style={isSelected && teamTheme ? { color: teamTheme.color } : undefined}>
                  {plays}×
                </span>
              </button>
            )
          })}
        </div>
      </Card>
    )
  }

  // Generate page: original behavior with target plays
  return <GeneratedPlayerStats schedule={schedule} playerMap={playerMap} />
}
