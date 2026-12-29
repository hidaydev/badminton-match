// src/components/generate/ScheduleComponents.tsx
// Extracted inline components from GeneratePage — v4.1 2-line stacked grid.

import AnnotatedPlayerName from '../AnnotatedPlayerName'
import type { Player, MatchConstraint, ScheduleSlot } from '../../types'
import { PLAYERS_PER_GAME } from '../../types'
import type { GeneratorResult } from '../../generator'
import { TIER_LABELS, TIER_COLORS } from '../../config/tiers'
import { computeBackToBackRunBySlot } from '../../utils/playerStats'
import { courtLabel } from '../../utils/courtLabel'
import { computeQuality } from '../../utils/quality'
import { GeneratedPlayerStats } from '../summary/PlayerStatsPanel'
import { Button } from '../../../components/Button'
import { Card } from '../../../components/Card'
import { t } from '../../../i18n'

// ── Tier letters ─────────────────────────────────────────────────────────────

function renderTierLetters(tiers: number[]) {
  return tiers.map((tier, index) => (
    <span
      key={`${tier}-${index}`}
      className={`text-2xs font-mono font-bold ${TIER_COLORS[tier] ?? 'text-fg-dim'}`}
    >
      {TIER_LABELS[tier] ?? tier}
    </span>
  ))
}

// ── Player line (2-line stacked layout so names never hard-clip at 393px) ───

function PlayerLine({
  player,
  backToBackRun,
  align,
}: {
  player: Player
  backToBackRun?: number
  align: 'left' | 'right'
}) {
  const b2bBadge = backToBackRun ? (
    <span
      className="shrink-0 rounded px-1 py-0.5 text-meta font-mono font-bold tabular-nums leading-none bg-warning/15 border border-warning/30 text-warning"
      title={`Back-to-back (${backToBackRun}×)`}
      aria-label={`Back-to-back ${backToBackRun}×`}
    >
      {backToBackRun}×
    </span>
  ) : null

  const tierBadge = (
    <span className={`hidden sm:inline text-2xs font-mono font-semibold shrink-0 ${TIER_COLORS[player.tier] ?? 'text-fg-dim'}`}>
      {TIER_LABELS[player.tier]}
    </span>
  )

  return (
    <div
      className={`flex items-center gap-1 min-w-0 max-w-full ${
        align === 'right' ? 'justify-end text-right' : 'justify-start text-left'
      }`}
    >
      {align === 'right' && tierBadge}
      {align === 'right' && b2bBadge}
      <span className="min-w-0 text-xs font-medium text-fg break-words">
        <AnnotatedPlayerName name={player.name} />
      </span>
      {align === 'left' && b2bBadge}
      {align === 'left' && tierBadge}
    </div>
  )
}

// ── Tier balance badge ───────────────────────────────────────────────────────

function TierBalance({ tiersA, tiersB }: { tiersA: number[]; tiersB: number[] }) {
  const sumA = tiersA.reduce((a, b) => a + b, 0)
  const sumB = tiersB.reduce((a, b) => a + b, 0)
  const diff = Math.abs(sumA - sumB)
  const badge = diff === 0 ? 'balanced' : `±${diff}`
  const color = diff === 0
    ? 'text-success bg-success/10 border-success/30'
    : diff === 1
      ? 'text-warning bg-warning/10 border-warning/30'
      : 'text-error bg-error/10 border-error/30'
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-2xs font-mono text-fg-dim">
        <span>{renderTierLetters(tiersA)}</span> {' '}{t('shared.versus')}{' '}<span>{renderTierLetters(tiersB)}</span>
      </span>
      <span className={`text-2xs font-mono px-1.5 py-0.5 rounded-lg border font-medium tabular-nums ${color}`}>{badge}</span>
    </div>
  )
}

// ── Game row (v4.1 2-line stacked 3-column grid inside round Card) ──────────

function GameRow({
  slot,
  teamA,
  teamB,
  playerMap,
  backToBackRunBySlot,
  courtName,
}: {
  slot: number
  teamA: [string, string]
  teamB: [string, string]
  playerMap: Map<string, Player>
  backToBackRunBySlot?: Record<string, Map<number, number>>
  courtName?: string
}) {
  const getPlayer = (id: string) => playerMap.get(id)
  const tiersA = teamA.map((id) => playerMap.get(id)?.tier ?? 2)
  const tiersB = teamB.map((id) => playerMap.get(id)?.tier ?? 2)
  const runFor = (id: string) => backToBackRunBySlot?.[id]?.get(slot)

  return (
    <div className="px-3.5 py-2.5 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-2xs font-mono text-fg-dim font-medium truncate">{courtName}</span>
        <TierBalance tiersA={tiersA} tiersB={tiersB} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5">
        <div className="flex flex-col gap-1 min-w-0 items-start">
          {teamA.map((id) => {
            const p = getPlayer(id)
            return p ? <PlayerLine key={id} player={p} backToBackRun={runFor(id)} align="left" /> : null
          })}
        </div>
        <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-lg border border-border-subtle bg-ground text-2xs font-mono text-fg-dim shrink-0">
          {t('shared.versus')}
        </span>
        <div className="flex flex-col gap-1 min-w-0 items-end">
          {teamB.map((id) => {
            const p = getPlayer(id)
            return p ? <PlayerLine key={id} player={p} backToBackRun={runFor(id)} align="right" /> : null
          })}
        </div>
      </div>
    </div>
  )
}

// ── Schedule view ────────────────────────────────────────────────────────────

export function ScheduleView({
  result,
  playerMap,
  slotsPerCourt,
  courtNames,
}: {
  result: GeneratorResult
  playerMap: Map<string, Player>
  slotsPerCourt: number[]
  courtNames: string[]
}) {
  const maxSlots = Math.max(
    Math.max(...slotsPerCourt),
    ...result.schedule.map((game) => game.slot + 1),
  )
  const firstSlot = result.schedule.length === 0
    ? 0
    : result.schedule.reduce((min, game) => Math.min(min, game.slot), maxSlots)
  const players = [...playerMap.values()]

  const bySlot = new Map<number, ScheduleSlot[]>()
  for (const game of result.schedule) {
    const list = bySlot.get(game.slot) ?? []
    list.push(game)
    bySlot.set(game.slot, list)
  }

  const backToBackRunBySlot = computeBackToBackRunBySlot(result.schedule, players.map((p) => p.id))

  const sittingOut = (slotIdx: number) => {
    const playing = new Set<string>()
    for (const g of bySlot.get(slotIdx) ?? []) {
      g.teamA.forEach((id) => playing.add(id))
      g.teamB.forEach((id) => playing.add(id))
    }
    return players.filter((p) => !playing.has(p.id))
  }

  return (
    <div className="flex flex-col gap-4">
      {Array.from({ length: maxSlots - firstSlot }, (_, i) => {
        const slot = firstSlot + i
        const games = bySlot.get(slot) ?? []
        const out = sittingOut(slot)
        return (
          <section key={slot} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-mono font-semibold text-fg-dim tabular-nums">
                {t('legacy.schedule.slot', { slot: i + 1 })}
              </span>
              {games.length > 0 && (
                <span className="text-2xs font-mono text-fg-dim tabular-nums">
                  {games.length}
                </span>
              )}
            </div>
            <Card variant="flush" radius="xl">
              <div className="divide-y divide-border-subtle">
                {games.map((g) => (
                  <GameRow
                    key={`${g.court}-${g.slot}`}
                    slot={g.slot}
                    teamA={g.teamA}
                    teamB={g.teamB}
                    playerMap={playerMap}
                    backToBackRunBySlot={backToBackRunBySlot}
                    courtName={courtLabel(courtNames, g.court)}
                  />
                ))}
              </div>
              {out.length > 0 && (
                <div className="border-t border-border-subtle bg-elevated/40 px-3.5 py-2 flex items-center gap-1.5 flex-wrap">
                  <span className="text-2xs text-fg-dim">{t('legacy.schedule.sitsOut')}</span>
                  {out.map((p) => (
                    <span key={p.id} className="text-2xs text-fg-dim bg-elevated border border-border-subtle px-1.5 py-0.5 rounded-lg">
                      <AnnotatedPlayerName name={p.name} />
                    </span>
                  ))}
                </div>
              )}
            </Card>
          </section>
        )
      })}

      <GeneratedPlayerStats schedule={result.schedule} playerMap={playerMap} />
    </div>
  )
}

// ── Quality banner ───────────────────────────────────────────────────────────

export function QualityBanner({ result, playerMap, fixMatches, onRetryUntilGood, retryInfo }: {
  result: GeneratorResult
  playerMap: Map<string, Player>
  fixMatches: MatchConstraint[]
  onRetryUntilGood?: () => void
  retryInfo: { attempts: number; perfect: boolean } | null
}) {
  const q = computeQuality(result, playerMap, fixMatches)
  if (!q) return null

  type Level = 'ok' | 'warn' | 'bad'
  const items: { label: string; detail: string; level: Level; hint?: string; infoOnly?: boolean }[] = [
    q.playSpread === 0
      ? { label: 'Play count', detail: 'perfectly balanced', level: 'ok' }
      : q.playSpread === 1
        ? { label: 'Play count', detail: `±1 (${q.minPlays}–${q.maxPlays}×)`, level: 'ok' }
        : { label: 'Play count', detail: `spread ${q.playSpread} (${q.minPlays}–${q.maxPlays}×)`, level: q.playSpread >= 3 ? 'bad' : 'warn' },

    q.unevenGames === 0
      ? { label: 'Match balance', detail: 'all fair', level: 'ok' }
      : { label: 'Match balance', detail: `${q.unevenGames} uneven game${q.unevenGames > 1 ? 's' : ''}`, level: q.unevenGames / q.totalGames > 0.3 ? 'bad' : 'warn' },

    q.repeatedPairs === 0
      ? { label: 'Partner variety', detail: 'all unique', level: 'ok' as Level, hint: q.excludedPairs > 0 ? `${q.excludedPairs} pair${q.excludedPairs > 1 ? 's' : ''} excluded (constrained)` : undefined }
      : { label: 'Partner variety', detail: `${q.repeatedPairs} pair${q.repeatedPairs > 1 ? 's' : ''} repeated`, level: (q.repeatedPairs >= 3 ? 'bad' : 'warn') as Level, hint: q.excludedPairs > 0 ? `${q.excludedPairs} pair${q.excludedPairs > 1 ? 's' : ''} excluded (constrained)` : undefined },

    q.repeatedOpponents === 0
      ? { label: 'Opponent variety', detail: 'all unique', level: 'ok' as Level, hint: q.excludedOpponents > 0 ? `${q.excludedOpponents} pair${q.excludedOpponents > 1 ? 's' : ''} excluded (constrained)` : undefined }
      : { label: 'Opponent variety', detail: `${q.repeatedOpponents} pair${q.repeatedOpponents > 1 ? 's' : ''} repeated`, level: (q.repeatedOpponents >= 3 ? 'bad' : 'warn') as Level, hint: q.excludedOpponents > 0 ? `${q.excludedOpponents} pair${q.excludedOpponents > 1 ? 's' : ''} excluded (constrained)` : undefined },
  ]

  const b2bRetryable = q.backToBackCount > q.backToBackFloor
  const b2bConfigLimited = q.backToBackFloor > 0 && !b2bRetryable
  const b2bDetail =
    q.backToBackCount === 0
      ? 'none'
      : q.backToBackFloor > 0
        ? `${q.backToBackCount} (min ${q.backToBackFloor})`
        : `${q.backToBackCount} instance${q.backToBackCount > 1 ? 's' : ''}`
  const backToBackItem = {
    label: 'Back-to-back',
    detail: b2bDetail,
    level: (q.backToBackCount === 0 ? 'ok' : 'warn') as Level,
    hint: b2bConfigLimited
      ? 'Unavoidable with this number of players and courts'
      : b2bRetryable
        ? 'Can be reduced — try regenerating'
        : undefined,
  }

  const hasBad = items.some((i) => i.level === 'bad' && !i.infoOnly)
  const hasWarn = items.some((i) => i.level === 'warn' && !i.infoOnly) || b2bRetryable
  const dot: Record<Level, string> = { ok: 'bg-success', warn: 'bg-warning', bad: 'bg-error' }
  const text: Record<Level, string> = { ok: 'text-success', warn: 'text-warning', bad: 'text-error' }
  const playerCount = playerMap.size
  const targetPlays = playerCount > 0 ? ((q.totalGames * PLAYERS_PER_GAME) / playerCount).toFixed(1) : '0.0'

  return (
    <div className="flex flex-col gap-3">
      {/* FigCraft 05.4: 3-column Fairness Summary Strip */}
      <Card variant="flush" radius="xl">
        <div className="grid grid-cols-3 divide-x divide-border-subtle">
          <div className="px-3 py-2.5 text-center">
            <div className="font-mono text-base font-bold text-fg tabular-nums">{targetPlays}×</div>
            <div className="text-2xs text-fg-dim mt-0.5">{t('wizard.generate.targetPlays')}</div>
          </div>
          <div className="px-3 py-2.5 text-center">
            <div className={`font-mono text-base font-bold tabular-nums ${q.backToBackCount === 0 ? 'text-success' : 'text-warning'}`}>
              {q.backToBackCount}
            </div>
            <div className="text-2xs text-fg-dim mt-0.5">{t('wizard.generate.backToBack')}</div>
          </div>
          <div className="px-3 py-2.5 text-center">
            <div className="font-mono text-base font-bold text-accent tabular-nums">{q.totalGames}</div>
            <div className="text-2xs text-fg-dim mt-0.5">{t('wizard.generate.totalGames')}</div>
          </div>
        </div>
      </Card>

      <div className={`rounded-xl border p-4 flex flex-col gap-2.5 ${
        hasBad
          ? 'bg-error/10 border-error/30'
          : hasWarn
            ? 'bg-warning/10 border-warning/30'
            : 'bg-success/10 border-success/30'
      }`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`text-sm font-semibold ${hasBad ? 'text-error' : hasWarn ? 'text-warning' : 'text-success'}`}>
              <span aria-hidden="true">{hasBad ? '⚠' : hasWarn ? '~' : '✓'}</span>{' '}
              {hasBad ? t('wizard.generate.quality.regenerate') : hasWarn ? t('wizard.generate.quality.warn') : t('wizard.generate.quality.good')}
            </span>
            {retryInfo && (
              <span className="text-2xs font-mono text-fg-dim tabular-nums">
                {retryInfo.perfect
                  ? t(retryInfo.attempts === 1 ? 'wizard.generate.quality.foundOne' : 'wizard.generate.quality.foundOther', { count: retryInfo.attempts })
                  : t(retryInfo.attempts === 1 ? 'wizard.generate.quality.bestOfOne' : 'wizard.generate.quality.bestOfOther', { count: retryInfo.attempts })}
              </span>
            )}
          </div>
          {(hasBad || hasWarn) && onRetryUntilGood && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onRetryUntilGood}
              className="shrink-0"
            >
              {t('legacy.schedule.retryUntilGood')}
            </Button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5">
          {items.map((item) => (
            <div key={item.label} className="flex items-center gap-1.5 min-w-0">
              <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot[item.level]}`} />
              <span className="text-2xs text-fg-dim shrink-0">{item.label}:</span>
              <span className={`text-2xs font-mono font-medium break-words min-w-0 tabular-nums ${text[item.level]}`}>{item.detail}</span>
              {item.hint && (
                <span title={item.hint} className="text-2xs text-fg-dim cursor-help shrink-0">ⓘ</span>
              )}
            </div>
          ))}
          <div className="sm:col-span-2 flex items-center gap-1.5 min-w-0">
            <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot[backToBackItem.level]}`} />
            <span className="text-2xs text-fg-dim shrink-0">{backToBackItem.label}:</span>
            <span className={`text-2xs font-mono font-medium tabular-nums ${text[backToBackItem.level]}`}>{backToBackItem.detail}</span>
            {backToBackItem.hint && (
              <span title={backToBackItem.hint} className="text-2xs text-fg-dim cursor-help shrink-0">ⓘ</span>
            )}
          </div>
        </div>
        {b2bConfigLimited && (
          <p className="text-2xs text-warning/90 leading-snug border-t border-warning/30 pt-2">
            {t('legacy.schedule.backToBackLimit', { backToBackCount: q.backToBackCount })}
          </p>
        )}
      </div>
    </div>
  )
}
