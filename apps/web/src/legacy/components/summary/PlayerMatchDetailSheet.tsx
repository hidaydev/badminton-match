import { Overlay } from '@/components/Overlay'
import AnnotatedPlayerName from '../AnnotatedPlayerName'
import type { Player, ScheduleSlot, GameScore, PlayerId, SetScore } from '../../types'
import { toPlayerId, toGameKey } from '../../types'
import type { PlayerStanding } from '../../utils/standings'
import { setsWon, describeSetsFor } from '../../utils/scoring'
import { courtLabel } from '../../utils/courtLabel'
import { ordinal } from '../../utils/ordinal'
import { t } from '../../../i18n'

interface GameRow {
  slot: number
  court: number
  partner: Player | undefined
  opponents: [Player | undefined, Player | undefined]
  scoreFor: number | null
  scoreAgainst: number | null
  onTeamA: boolean
  sets: SetScore[] | undefined
  won: boolean | null
}

interface PlayerMatchDetailSheetProps {
  player: PlayerStanding | null
  rank: number
  schedule: ScheduleSlot[]
  gameScores: Record<string, GameScore>
  players: Player[]
  courtNames?: string[]
  voidPlayerIds?: Iterable<string>
  skippedPlayers?: Record<string, string[]>
  onClose: () => void
}

function buildGameRows(
  playerId: string,
  schedule: ScheduleSlot[],
  gameScores: Record<string, GameScore>,
  players: Player[],
  voidPlayerIds?: Iterable<string>,
  skippedPlayers?: Record<string, string[]>,
): GameRow[] {
  const pid = toPlayerId(playerId)
  const voidSet = voidPlayerIds ? new Set(voidPlayerIds) : null
  const findPlayer = (id: PlayerId) => players.find(p => p.id === id)

  return schedule
    .filter(slot => slot.teamA.includes(pid) || slot.teamB.includes(pid))
    // skip_player semantics (matches computeStandings): a game with absent
    // players still counts for the players who did play. It is skipped only
    // when the player's team (or the opposing team) has no active player at
    // all. A per-game skip is added as a void for that game.
    .filter(slot => {
      const key = toGameKey(slot.slot, slot.court)
      const skipSet = skippedPlayers?.[key] ? new Set(skippedPlayers[key]) : null
      const isVoid = (id: string) => (voidSet?.has(id) ?? false) || (skipSet?.has(id) ?? false)
      const inA = slot.teamA.includes(pid)
      const myTeam = inA ? slot.teamA : slot.teamB
      const oppTeam = inA ? slot.teamB : slot.teamA
      // If the player is skipped in this game, do not show it (they did not play)
      if (skipSet?.has(playerId)) return false
      return myTeam.some(id => !isVoid(id)) && oppTeam.some(id => !isVoid(id))
    })
    .sort((a, b) => a.slot - b.slot || a.court - b.court)
    .map(slot => {
      const inTeamA = slot.teamA.includes(pid)
      const myTeam = inTeamA ? slot.teamA : slot.teamB
      const oppTeam = inTeamA ? slot.teamB : slot.teamA
      const partnerId = myTeam.find(id => id !== pid) ?? toPlayerId('')
      const key = toGameKey(slot.slot, slot.court)
      const score = gameScores[key]
      const sets = score?.sets
      const won = sets && sets.length > 0
        ? (() => {
            const count = setsWon(sets)
            return inTeamA ? count.a > count.b : count.b > count.a
          })()
        : score
          ? (inTeamA ? score.a > score.b : score.b > score.a)
          : null

      return {
        slot: slot.slot,
        court: slot.court,
        partner: findPlayer(partnerId),
        opponents: [findPlayer(oppTeam[0]), findPlayer(oppTeam[1])],
        scoreFor: score ? (inTeamA ? score.a : score.b) : null,
        scoreAgainst: score ? (inTeamA ? score.b : score.a) : null,
        onTeamA: inTeamA,
        sets,
        won,
      }
    })
}

export default function PlayerMatchDetailSheet({
  player,
  rank,
  schedule,
  gameScores,
  players,
  courtNames,
  voidPlayerIds,
  skippedPlayers,
  onClose,
}: PlayerMatchDetailSheetProps) {
  if (!player) return null

  const games = buildGameRows(player.player.id, schedule, gameScores, players, voidPlayerIds, skippedPlayers)

  return (
    <Overlay
      onClose={onClose}
      title={<AnnotatedPlayerName name={player.player.name} />}
      description={
        <span className="font-mono tabular-nums">
          {ordinal(rank)} · {player.wins}–{player.losses}
        </span>
      }
    >
      {/* FigCraft 03.8: Unified hairline 3-col stat bar */}
      <div className="mb-4 grid grid-cols-3 divide-x divide-border-subtle rounded-xl border border-border-subtle bg-elevated/40">
        <div className="py-2.5 text-center">
          <div className="text-lg font-mono font-bold text-success tabular-nums">{player.wins}</div>
          <div className="text-2xs text-fg-dim">{t('legacy.matchDetail.won')}</div>
        </div>
        <div className="py-2.5 text-center">
          <div className="text-lg font-mono font-bold text-error tabular-nums">{player.losses}</div>
          <div className="text-2xs text-fg-dim">{t('legacy.matchDetail.lost')}</div>
        </div>
        <div className="py-2.5 text-center">
          <div className="text-lg font-mono font-bold text-fg tabular-nums">{player.wins + player.losses}</div>
          <div className="text-2xs text-fg-dim">{t('shared.gameStatus.played')}</div>
        </div>
      </div>

      <h3 className="text-xs font-medium text-fg-dim mb-2">{t('legacy.matchDetail.history')}</h3>
      {games.length === 0 ? (
        <p className="text-sm text-fg-dim">{t('legacy.matchDetail.empty')}</p>
      ) : (
        <div className="divide-y divide-border-subtle rounded-xl border border-border-subtle bg-elevated/30 overflow-hidden">
          {games.map((game, i) => (
            <div key={i} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                <div className="flex items-center gap-1.5 text-2xs font-mono text-fg-dim tabular-nums">
                  <span>
                    {courtNames?.[game.court]
                      ? `${t('summary.roundLabel', { n: game.slot + 1 })} · ${courtLabel(courtNames, game.court)}`
                      : t('legacy.matchDetail.gameCourt', {
                          game: game.slot + 1,
                          court: courtNames ? courtLabel(courtNames, game.court) : game.court + 1,
                        })}
                  </span>
                  {game.won !== null && (
                    <span className={`font-semibold ${game.won ? 'text-success' : 'text-error'}`}>
                      {game.won ? t('legacy.matchDetail.won') : t('legacy.matchDetail.lost')}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-fg min-w-0">
                  <span className="font-medium min-w-0 break-words">
                    {game.partner?.name ? <AnnotatedPlayerName name={game.partner.name} className="break-words" /> : '?'}
                  </span>
                  <span className="text-fg-dim shrink-0">{t('shared.versus')}</span>
                  <span className="text-fg-dim min-w-0 max-w-full inline-flex items-center gap-1">
                    <span className="min-w-0 break-words">
                      {game.opponents[0]?.name ? <AnnotatedPlayerName name={game.opponents[0].name} className="break-words" /> : '?'}
                    </span>
                    <span className="shrink-0">{'&'}</span>
                    <span className="min-w-0 break-words">
                      {game.opponents[1]?.name ? <AnnotatedPlayerName name={game.opponents[1].name} className="break-words" /> : '?'}
                    </span>
                  </span>
                </div>
              </div>
              <div className="shrink-0 text-right font-mono tabular-nums">
                {game.sets && game.sets.length > 0 ? (
                  <>
                    <div className="text-sm font-bold text-fg">
                      {describeSetsFor(game.sets, game.onTeamA)}
                    </div>
                    {game.sets.length > 1 && (
                      <div className="text-2xs text-fg-dim">
                        {(() => {
                          const count = setsWon(game.sets)
                          return `${game.onTeamA ? count.a : count.b} - ${game.onTeamA ? count.b : count.a}`
                        })()}
                      </div>
                    )}
                  </>
                ) : game.scoreFor !== null ? (
                  <div className="text-sm font-bold text-fg">
                    {game.scoreFor}–{game.scoreAgainst}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </Overlay>
  )
}
