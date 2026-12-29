import { useMemo } from 'react'
import { Card } from '@/components/Card'
import { EmptyState } from '@/components/EmptyState'
import { ErrorText } from '@/components/ErrorText'
import { Input } from '@/components/Field'
import Icon from '@/components/Icon'
import { Overlay } from '@/components/Overlay'
import { SCORE_CEILING } from '@majadu/scoreboard-ui'
import AnnotatedPlayerName from '../AnnotatedPlayerName'
import { HIGHLIGHTED_PLAYERS, TEAM_HIGHLIGHT_ENABLED } from '../../config/teamHighlights'
import { DndContext } from '@dnd-kit/core'
import type { GeneratorResult } from '../../generator'
import type { Player, GameScore, SessionScoring } from '../../types'
import { toGameKey } from '../../types'
import { draftFromScore, type MatchDraft, type ScoreFailure } from './useScoreDraft'
import { describeSets, setsWon } from '../../utils/scoring'
import { computeBackToBackRunBySlot } from '../../utils/playerStats'
import { courtLabel } from '../../utils/courtLabel'
import { timeToMinutes, minutesToTime } from '../../utils/time'
import type { TeamSwapTarget } from '../../utils/swap'
import type { PlayerChipMode } from './PlayerChipRenderer'
import PlayerChipRenderer from './PlayerChipRenderer'
import type { GridInteraction } from './useGridInteraction'
import SlotGameCard from './SlotGameCard'
import { Spinner } from '@/components/Spinner'
import { t } from '@/i18n'

/** Everything the grid draws. Read only: the grid never writes back into it. */
export interface ScheduleGridData {
  result: GeneratorResult
  slotsPerCourt: number[]
  courtNames: string[]
  sessionStart: string
  slotMinutes: number
  playerMap: Map<string, Player>
  playedGames: string[]
  gameScores: Record<string, GameScore>
  scoring?: SessionScoring
  effectiveAbsent: Set<string>
  effectiveSkipped?: Record<string, Set<string>>
  highlightedPlayerId?: string | null
  filterToHighlighted?: boolean
  selectedRound?: number | null
}

/** A score-channel intent; the grid reports it and the owner decides. */
export type ScheduleGridScoreChange =
  | { kind: 'expand'; key: string; draft: MatchDraft }
  | { kind: 'collapse' }
  | { kind: 'set'; key: string; index: number; side: 'a' | 'b'; value: string }
  | { kind: 'save'; key: string }
  | { kind: 'clear'; key: string }
  | { kind: 'retry'; key: string }
  | { kind: 'dismiss'; key: string }

/** The inline score editor is controlled: value in, intent out. */
export interface ScheduleGridScores {
  value: {
    expanded: string | null
    drafts: Record<string, MatchDraft>
    error: string | null
    failures: Record<string, ScoreFailure>
  }
  onChange: (change: ScheduleGridScoreChange) => void
}

export interface ScheduleGridProps {
  data: ScheduleGridData
  mode: PlayerChipMode
  locked: boolean
  saving: boolean
  scores?: ScheduleGridScores
  /** Edit-mode channel. Absent means the grid renders read only. */
  interaction?: GridInteraction
  onTogglePlayedGame?: (key: string) => void
  onSkipToggle?: (gameKey: string, playerId: string) => void
}

const INERT_SCORES: ScheduleGridScores = {
  value: { expanded: null, drafts: {}, error: null, failures: {} },
  onChange: () => {},
}
const noop = () => {}

/**
 * Majadu v4.1 2-Line Compact Grid Schedule:
 * - Each round sits in a single grouped hairline Card with a crisp `Round #N · HH:MM` header.
 * - Each court row gives Team A (left) and Team B (right) two dedicated stacked player lines
 *   flanking a centered Court + Score pill (`Lap. 11` over `30 – 24` or BO3 `2 – 1`), freeing
 *   ~126px per player name at 393px so real club names never truncate unnecessarily.
 * - Multi-set (BO3) games attach a compact centered set-breakdown strip directly beneath the pill.
 */
export default function ScheduleGrid({
  data,
  mode,
  locked,
  saving,
  scores = INERT_SCORES,
  interaction,
  onTogglePlayedGame,
  onSkipToggle,
}: ScheduleGridProps) {
  const {
    result,
    slotsPerCourt,
    courtNames,
    sessionStart,
    slotMinutes,
    playerMap,
    playedGames,
    gameScores,
    scoring,
    effectiveAbsent,
    effectiveSkipped = {},
    highlightedPlayerId,
    filterToHighlighted = false,
    selectedRound = null,
  } = data
  const { expanded: expandedScore, drafts: draftScores, error: scoreError, failures: scoreFailures } = scores.value
  const onScoreChange = scores.onChange
  const editState = interaction?.state
  const editActions = interaction?.actions
  const swapSelected = editState?.swapSelected ?? null
  const pendingSwap = editState?.pendingSwap ?? null
  const teamSwapSelected = editState?.teamSwapSelected ?? null
  const pendingTeamSwap = editState?.pendingTeamSwap ?? null
  const replaceTarget = editState?.replaceTarget ?? null
  const changeTarget = editState?.changeTarget ?? null
  const sensors = editState?.sensors
  const handleChipClick = editActions?.onChipClick ?? noop
  const handleTeamClick = editActions?.onTeamClick ?? noop
  const handleReplaceToggle = editActions?.onReplaceToggle ?? noop
  const handleChangeSelect = editActions?.onChangeSelect ?? noop

  const played = useMemo(() => new Set(playedGames), [playedGames])

  const backToBackRunBySlot = useMemo(
    () => computeBackToBackRunBySlot(result.schedule, [...playerMap.keys()]),
    [result.schedule, playerMap],
  )

  const bySlot = new Map<number, typeof result.schedule>()
  for (const game of result.schedule) {
    const list = bySlot.get(game.slot) ?? []
    list.push(game)
    bySlot.set(game.slot, list)
  }

  const maxSlots = Math.max(
    Math.max(...slotsPerCourt),
    ...result.schedule.map(g => g.slot + 1),
  )
  const firstSlot = result.schedule.length === 0
    ? 0
    : result.schedule.reduce((min, game) => Math.min(min, game.slot), maxSlots)

  function name(id: string): string {
    return playerMap.get(id)?.name ?? id
  }

  // Resolve the active game when the FigCraft 05.6 BO3 Score Bottom Sheet is open.
  const expandedGameMatch = expandedScore
    ? result.schedule.find((g) => toGameKey(g.slot, g.court) === expandedScore) ?? null
    : null
  const expandedGame = expandedGameMatch && expandedScore ? { key: expandedScore, game: expandedGameMatch } : null

  const visibleRounds = Array.from({ length: maxSlots - firstSlot }, (_, i) => {
    const s = firstSlot + i
    if (selectedRound !== null && selectedRound !== i) return null
    const allGames = (bySlot.get(s) ?? []).sort((a, b) => a.court - b.court)
    const games = filterToHighlighted && highlightedPlayerId
      ? allGames.filter((g) => g.teamA.includes(highlightedPlayerId as never) || g.teamB.includes(highlightedPlayerId as never))
      : allGames
    if (filterToHighlighted && highlightedPlayerId && games.length === 0) return null
    return { i, s, games }
  }).filter((round): round is NonNullable<typeof round> => round !== null)

  const scheduleGrid = (
    <div className="relative flex flex-col gap-4">
      {filterToHighlighted && highlightedPlayerId && visibleRounds.length === 0 && (
        <Card radius="xl">
          <EmptyState title={t('summary.onlyMyMatchesEmpty')} />
        </Card>
      )}
      {visibleRounds.map(({ i, s, games }) => {
        const roundTime = minutesToTime(timeToMinutes(sessionStart) + s * slotMinutes)
        const roundDoneCount = games.filter((g) => played.has(toGameKey(s, g.court))).length

        return (
          <section key={s} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-fg-dim tabular-nums">
                <span className="font-mono tabular-nums">#{i + 1}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-2xs">{roundTime}</span>
                {scoring && scoring.gamesToWin > 1 && (
                  <span className="text-2xs font-mono text-fg-dim">{scoring.label}</span>
                )}
              </div>
              {games.length > 0 && (
                <span className="text-2xs font-mono text-fg-dim tabular-nums">
                  {roundDoneCount}/{games.length}
                </span>
              )}
            </div>

            <Card variant="flush" radius="xl">
              <div className="divide-y divide-border-subtle">
                {games.map((g) => {
                  const key = toGameKey(s, g.court)
                  const done = played.has(key)
                  const savedScore = gameScores[key]
                  const isOpen = expandedScore === key
                  const savedSets = savedScore?.sets
                  const multiSet = !!scoring &&
                    (scoring.gamesToWin > 1 || (savedSets?.length ?? 0) > 1)
                  const won = savedScore && savedSets && multiSet ? setsWon(savedSets) : null
                  const scoreA = savedScore ? (won ? won.a : savedScore.a) : null
                  const scoreB = savedScore ? (won ? won.b : savedScore.b) : null
                  const headline = scoreA !== null && scoreB !== null ? `${scoreA}–${scoreB}` : ''
                  const setLine = savedSets && savedSets.length > 1 ? describeSets(savedSets) : ''
                  const isLiveTie = multiSet && scoreA !== null && scoreB !== null && scoreA === scoreB
                  const winner: 'A' | 'B' | null =
                    scoreA !== null && scoreB !== null
                      ? scoreA > scoreB
                        ? 'A'
                        : scoreB > scoreA
                          ? 'B'
                          : null
                      : null

                  const teamANames = g.teamA.map((id) => playerMap.get(id)?.name ?? id).join(' & ')
                  const teamBNames = g.teamB.map((id) => playerMap.get(id)?.name ?? id).join(' & ')
                  const cLabel = courtLabel(courtNames, g.court)

                  function teamCell(team: 'A' | 'B') {
                    const ids = team === 'A' ? g.teamA : g.teamB
                    const sideOutcome: 'win' | 'lose' | null =
                      winner === null ? null : winner === team ? 'win' : 'lose'
                    const align = team === 'A' ? 'left' : 'right'

                    if (mode === 'teamSwap') {
                      const tgt: TeamSwapTarget = { slot: s, court: g.court, team }
                      const teamIsSelected = teamSwapSelected?.slot === s && teamSwapSelected?.court === g.court && teamSwapSelected?.team === team
                      const teamIsPending = !!(pendingTeamSwap && (
                        (pendingTeamSwap.t1.slot === s && pendingTeamSwap.t1.court === g.court && pendingTeamSwap.t1.team === team) ||
                        (pendingTeamSwap.t2.slot === s && pendingTeamSwap.t2.court === g.court && pendingTeamSwap.t2.team === team)
                      ))
                      const teamIsDimmed = !!pendingTeamSwap && !teamIsPending
                      return (
                        <button
                          type="button"
                          onClick={() => !pendingTeamSwap && handleTeamClick(tgt)}
                          disabled={!!pendingTeamSwap}
                          aria-pressed={teamIsSelected}
                          className={`min-h-11 flex flex-col justify-center gap-0.5 min-w-0 px-2 py-1 rounded-lg border transition-colors focus-ring ${
                            align === 'right' ? 'items-end text-right' : 'items-start text-left'
                          } ${
                            teamIsSelected ? 'border-accent bg-accent/15' : 'bg-elevated border-border hover:border-accent/60'
                          } ${teamIsDimmed ? 'opacity-30' : ''}`}
                        >
                          {ids.map((id, idx) => (
                            <span key={idx} className="text-xs font-medium text-fg min-w-0 max-w-full break-words">
                              <AnnotatedPlayerName name={name(id)} className="min-w-0 break-words" />
                            </span>
                          ))}
                        </button>
                      )
                    }

                    return (
                      <div
                        className={`flex flex-col ${mode === 'idle' ? 'gap-1' : 'gap-2.5'} min-w-0 ${
                          align === 'right' ? 'items-end text-right' : 'items-start text-left'
                        }`}
                      >
                        {([0, 1] as const).map((idx) => {
                          const id = ids[idx]
                          const n = name(id)
                          const chipSelected =
                            (swapSelected?.slot === s && swapSelected?.court === g.court && swapSelected?.playerId === id) ||
                            !!(pendingSwap && (
                              (pendingSwap.t1.slot === s && pendingSwap.t1.court === g.court && pendingSwap.t1.playerId === id) ||
                              (pendingSwap.t2.slot === s && pendingSwap.t2.court === g.court && pendingSwap.t2.playerId === id)
                            ))
                          const chipDimmed = !!pendingSwap && !chipSelected
                          return (
                            <div
                              key={idx}
                              className={`flex items-center min-w-0 max-w-full ${
                                align === 'right' ? 'justify-end' : 'justify-start'
                              } ${chipDimmed ? 'opacity-30' : ''}`}
                            >
                              <PlayerChipRenderer
                                playerName={n}
                                team={team}
                                position={idx}
                                mode={mode}
                                done={done}
                                pendingSwap={pendingSwap}
                                isSelected={chipSelected}
                                isAbsent={effectiveAbsent.has(id)}
                                isSkipped={!!effectiveSkipped[toGameKey(s, g.court)]?.has(id)}
                                hasScore={!!gameScores[toGameKey(s, g.court)]}
                                replaceTarget={replaceTarget}
                                changeTarget={changeTarget}
                                onChipClick={handleChipClick}
                                onReplaceToggle={handleReplaceToggle}
                                onChangeSelect={handleChangeSelect}
                                onSkipToggle={onSkipToggle}
                                slot={s}
                                court={g.court}
                                playerId={id}
                                backToBackRun={backToBackRunBySlot[id]?.get(s)}
                                outcome={sideOutcome}
                                align={align}
                                isHighlighted={highlightedPlayerId === id}
                                clip
                              />
                            </div>
                          )
                        })}
                      </div>
                    )
                  }

                  const allPlayers = [...g.teamA, ...g.teamB] as string[]
                  const isHighlighted = highlightedPlayerId ? allPlayers.includes(highlightedPlayerId) : false
                  const isDimmed = highlightedPlayerId ? !isHighlighted : false
                  const highlightedName = TEAM_HIGHLIGHT_ENABLED && highlightedPlayerId ? playerMap.get(highlightedPlayerId)?.name ?? null : null
                  const highlightedTeam = highlightedName ? HIGHLIGHTED_PLAYERS[highlightedName] ?? null : null

                  const gameRow = (
                    <div
                      data-game-row=""
                      className={`flex flex-col gap-1.5 px-3 py-2.5 select-none transition-colors ${
                        isHighlighted && TEAM_HIGHLIGHT_ENABLED && highlightedTeam === 'Green Grove'
                          ? 'bg-success/10 border-l-2 border-l-success'
                          : isHighlighted && TEAM_HIGHLIGHT_ENABLED && highlightedTeam === 'Blue Waves'
                            ? 'bg-info/10 border-l-2 border-l-info'
                            : isHighlighted
                              ? 'bg-accent/10 border-l-2 border-l-accent'
                              : ''
                      } ${isDimmed ? 'opacity-30' : ''}`}
                    >
                      {/* Main 3-column 2-line precision grid: Team A | Center Court+Score | Team B */}
                      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5">
                        {teamCell('A')}

                        {/* Center column: court label over side-by-side played check & score pill */}
                        <div className="flex flex-col items-center gap-1.5 shrink-0 min-w-22">
                          <span
                            className="min-w-0 max-w-22 truncate text-2xs font-mono font-semibold text-fg-dim text-center"
                            title={cLabel}
                          >
                            {cLabel}
                          </span>
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => { if (!locked && !saving && mode === 'idle') onTogglePlayedGame?.(key) }}
                              disabled={locked || saving || mode !== 'idle' || !onTogglePlayedGame}
                              aria-pressed={done}
                              aria-label={`Played: ${teamANames} vs ${teamBNames}`}
                              className={`hit44 w-8 min-h-11 shrink-0 rounded-lg border flex items-center justify-center transition-colors focus-ring disabled:cursor-not-allowed ${
                                locked || mode !== 'idle' ? 'opacity-30' : saving ? 'opacity-50' : 'cursor-pointer'
                              } ${
                                done
                                  ? 'bg-success border-success text-ground'
                                  : 'border-border bg-elevated text-transparent hover:border-fg-dim'
                              }`}
                            >
                              {done && <Icon name="check" size={12} />}
                            </button>

                            {mode === 'idle' && (savedScore && !isOpen ? (
                              <button
                                type="button"
                                disabled={locked}
                                onClick={() => { if (!locked) { onScoreChange({ kind: 'expand', key, draft: draftFromScore(savedScore, scoring) }) } }}
                                aria-label={
                                  locked
                                    ? `Score: ${teamANames} ${headline}${setLine ? `, sets ${setLine}` : ''}`
                                    : `Score: ${teamANames} ${headline}${setLine ? `, sets ${setLine}` : ''}. Edit score`
                                }
                                className={`inline-flex items-center justify-center min-w-14 min-h-11 px-2 rounded-lg border font-mono text-xs font-bold tabular-nums transition-colors focus-ring ${
                                  isLiveTie
                                    ? 'bg-accent/12 border-accent/40 text-accent'
                                    : 'bg-elevated border-border text-fg'
                                } ${locked ? 'cursor-default' : 'hover:border-accent/60 cursor-pointer'}`}
                              >
                                {headline}
                              </button>
                            ) : !locked ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isOpen) { onScoreChange({ kind: 'collapse' }) }
                                  else { onScoreChange({ kind: 'expand', key, draft: draftFromScore(undefined, scoring) }) }
                                }}
                                aria-label={isOpen ? '▲ score' : '+ score'}
                                className="inline-flex items-center justify-center min-w-14 min-h-11 px-2 rounded-lg border border-border-subtle bg-ground font-mono text-xs text-fg-dim hover:text-fg hover:border-border transition-colors cursor-pointer focus-ring"
                              >
                                {isOpen ? '▲' : '+'}
                              </button>
                            ) : (
                              <span className="inline-flex items-center justify-center min-w-14 min-h-11 px-2 rounded-lg border border-border-subtle bg-ground font-mono text-2xs text-fg-dim">
                                {t('shared.versus')}
                              </span>
                            ))}
                          </div>
                        </div>

                        {teamCell('B')}
                      </div>

                      {/* BO3 Set Breakdown Sub-Strip (only when multi-set scores exist) */}
                      {savedSets && savedSets.length > 1 && !isOpen && (
                        <div className="flex items-center justify-center gap-2 text-2xs font-mono tabular-nums pt-0.5">
                          {savedSets.map((set, sIdx) => (
                            <span key={sIdx} className="inline-flex items-center gap-0.5">
                              {sIdx > 0 && <span className="text-border mr-1.5">·</span>}
                              <span className={set.a > set.b ? 'text-fg font-semibold' : 'text-fg-dim'}>
                                {set.a}
                              </span>
                              <span className="text-fg-dim">–</span>
                              <span className={set.b > set.a ? 'text-fg font-semibold' : 'text-fg-dim'}>
                                {set.b}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Failed score write banner */}
                      {scoreFailures[key] && (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-error/50 bg-error/10 px-2.5 py-1.5">
                          <ErrorText as="span" inherit className="text-xs text-error">
                            {t('session.score.notSaved')} {scoreFailures[key].message}
                          </ErrorText>
                          <span className="ml-auto flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onScoreChange({ kind: 'retry', key })}
                              disabled={saving}
                              className="min-h-11 rounded-lg border border-error/60 px-2.5 text-xs font-semibold text-error transition-colors hover:bg-error/20 disabled-dim"
                            >
                              {t('session.action.retry')}
                            </button>
                            <button
                              type="button"
                              onClick={() => onScoreChange({ kind: 'dismiss', key })}
                              className="min-h-11 rounded-lg px-2 text-xs text-fg-dim underline underline-offset-2 transition-colors hover:text-fg"
                              aria-label={t('session.score.dismiss', { teams: `${teamANames} vs ${teamBNames}` })}
                            >
                              {t('session.action.dismiss')}
                            </button>
                          </span>
                        </div>
                      )}
                    </div>
                  )

                  return mode === 'slotSwap' ? (
                    <SlotGameCard key={key} id={key}>
                      {gameRow}
                    </SlotGameCard>
                  ) : (
                    <div key={key}>{gameRow}</div>
                  )
                })}
              </div>
            </Card>
          </section>
        )
      })}

      {/* FigCraft 05.6: BO3 / Single-Set Score Entry Bottom Sheet */}
      {expandedGame && (() => {
        const { key, game: g } = expandedGame
        const savedScore = gameScores[key]
        const draft = draftScores[key] ?? draftFromScore(savedScore, scoring)
        const teamANames = g.teamA.map((id) => playerMap.get(id)?.name ?? id).join(' & ')
        const teamBNames = g.teamB.map((id) => playerMap.get(id)?.name ?? id).join(' & ')
        const cLabel = courtLabel(courtNames, g.court)
        const roundIdx = g.slot - firstSlot + 1
        const liveTally = draft.reduce(
          (acc, row) => {
            const a = row.a.trim() === '' ? NaN : Number(row.a)
            const b = row.b.trim() === '' ? NaN : Number(row.b)
            if (Number.isFinite(a) && Number.isFinite(b) && a !== b) {
              if (a > b) acc.a += 1
              else acc.b += 1
            }
            return acc
          },
          { a: 0, b: 0 },
        )
        const showSetTally = draft.length > 1

        return (
          <Overlay
            onClose={() => onScoreChange({ kind: 'collapse' })}
            dismissible={!saving}
            closeLabel={t('summary.close')}
            title={`${t('summary.roundLabel', { n: roundIdx })} · ${cLabel}`}
            description={
              scoring
                ? t('legacy.scheduleGrid.format', {
                    label: scoring.label,
                    games: scoring.gamesToWin,
                    unit: scoring.gamesToWin === 1 ? 'set' : 'sets',
                    points: scoring.pointsToWin,
                  })
                : undefined
            }
            footer={
              <div className="flex items-center gap-2">
                {savedScore && (
                  <button
                    type="button"
                    onClick={() => onScoreChange({ kind: 'clear', key })}
                    disabled={saving}
                    className="flex-1 min-h-11 rounded-xl border border-border bg-elevated px-3 text-sm font-medium text-fg-dim hover:text-fg transition-colors disabled-dim disabled:cursor-not-allowed focus-ring"
                  >
                    {t('legacy.clear')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onScoreChange({ kind: 'save', key })}
                  disabled={saving}
                  className="flex-1 min-h-11 rounded-xl bg-accent hover:brightness-105 px-4 text-sm font-semibold text-ground transition-[filter] disabled-dim disabled:cursor-not-allowed flex items-center justify-center gap-1.5 focus-ring"
                >
                  {saving && <Spinner size={12} />}
                  {saving ? t('summary.saving') : t('legacy.save')}
                </button>
              </div>
            }
          >
            <div className="flex flex-col gap-4 pt-1">
              {/* Matchup header card */}
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-xl border border-border-subtle bg-ground px-3.5 py-3">
                <div className="flex flex-col gap-0.5 min-w-0 text-left">
                  {g.teamA.map((id, idx) => (
                    <span key={idx} className="text-xs font-semibold text-fg leading-tight break-words">
                      <AnnotatedPlayerName name={name(id)} />
                    </span>
                  ))}
                </div>
                <div className="flex flex-col items-center shrink-0">
                  {showSetTally ? (
                    <span className="font-mono text-base font-bold tabular-nums text-accent">
                      {liveTally.a} – {liveTally.b}
                    </span>
                  ) : (
                    <span className="font-mono text-xs text-fg-dim">{t('shared.versus')}</span>
                  )}
                </div>
                <div className="flex flex-col gap-0.5 min-w-0 text-right">
                  {g.teamB.map((id, idx) => (
                    <span key={idx} className="text-xs font-semibold text-fg leading-tight break-words">
                      <AnnotatedPlayerName name={name(id)} />
                    </span>
                  ))}
                </div>
              </div>

              {/* Per-set inputs */}
              <div className="flex flex-col gap-2.5">
                {draft.map((row, index) => {
                  const numA = row.a.trim() === '' ? NaN : Number(row.a)
                  const numB = row.b.trim() === '' ? NaN : Number(row.b)
                  const aWins = Number.isFinite(numA) && Number.isFinite(numB) && numA > numB
                  const bWins = Number.isFinite(numA) && Number.isFinite(numB) && numB > numA
                  return (
                    <div
                      key={index}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-elevated/40 px-3 py-2"
                    >
                      <span className="w-12 text-xs font-mono font-medium text-fg-dim tabular-nums">
                        {t('legacy.scheduleGrid.set', { set: index + 1 })}
                      </span>
                      <div className="flex items-center gap-2.5">
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={SCORE_CEILING}
                          value={row.a}
                          onChange={(e) => onScoreChange({ kind: 'set', key, index, side: 'a', value: e.target.value })}
                          className={`w-16 px-2 text-lg font-mono font-bold text-center tabular-nums bg-ground ${aWins ? 'border-accent/60 text-accent' : ''}`}
                          aria-label={`Set ${index + 1} score for ${teamANames}`}
                        />
                        <span className="text-fg-dim font-mono font-bold text-base">–</span>
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={SCORE_CEILING}
                          value={row.b}
                          onChange={(e) => onScoreChange({ kind: 'set', key, index, side: 'b', value: e.target.value })}
                          className={`w-16 px-2 text-lg font-mono font-bold text-center tabular-nums bg-ground ${bWins ? 'border-accent/60 text-accent' : ''}`}
                          aria-label={`Set ${index + 1} score for ${teamBNames}`}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>

              {scoreError && (
                <ErrorText inherit className="text-xs text-error text-center">{scoreError}</ErrorText>
              )}
            </div>
          </Overlay>
        )
      })()}
    </div>
  )

  return mode === 'slotSwap' ? (
    <DndContext sensors={sensors} onDragEnd={editActions?.onDragEnd}>
      {scheduleGrid}
    </DndContext>
  ) : scheduleGrid
}
