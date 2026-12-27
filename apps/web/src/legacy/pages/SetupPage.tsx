import { useEffect, useId, useState } from 'react'
import { useStore } from '../store'
import { selectTotalGames } from '../store/selectors'
import { PLAYERS_PER_GAME } from '../types'
import type { SessionScoring } from '../types'
import { timeToMinutes, minutesToTime, todayLocal } from '../utils/time'
import { setActiveTimeZone } from '../../utils/day'
import { courtLabel } from '../utils/courtLabel'
import { useLegacySlug, useNavigate } from '../router'
import { fetchCommunityConfigBundle } from '../../community/api'
import type { ScoringPreset } from '../../community/api'
import { Radio } from '../../components/Radio'
import { t } from '../../i18n'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { ErrorText } from '../../components/ErrorText'
import { Field, Input, Select } from '../../components/Field'
import Icon from '../../components/Icon'
import { WizardCta } from '../components/wizard/WizardCta'

// ── helpers ───────────────────────────────────────────────────────────────────

function timeOptions(from: number, to: number): string[] {
  const opts: string[] = []
  for (let m = from; m <= to; m += 60) opts.push(minutesToTime(m))
  return opts
}

const DURATION_OPTIONS = [15, 20, 30]

// ── sub-components ────────────────────────────────────────────────────────────

function PlaysPerPlayer({ totalGames, playerCount }: { totalGames: number; playerCount: number }) {
  if (playerCount < 2 || totalGames === 0) return null
  const total = totalGames * PLAYERS_PER_GAME
  const min = Math.floor(total / playerCount)
  const max = Math.ceil(total / playerCount)
  const label = min === max ? `${min}x` : `${min}–${max}x`
  return (
    <span className="text-fg-dim">
      {' '}{t('legacy.setup.playsPerPlayer')}{' '}<strong className="font-mono text-fg tabular-nums">{label}</strong>
    </span>
  )
}

/** Apple-Settings style horizontal row with right-aligned compact stepper. */
function StepperRow({
  label,
  value,
  min,
  max,
  onChange,
  disabled,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (v: number) => void
  disabled: boolean
}) {
  return (
    <div
      className="flex min-h-11 items-center justify-between gap-3 px-4 py-2.5"
      role="group"
      aria-label={label}
    >
      <span className="text-sm font-medium text-fg">{label}</span>
      <div className="inline-flex items-center rounded-xl border border-border bg-ground p-0.5">
        <button
          type="button"
          aria-label={`Decrease ${label.toLowerCase()}`}
          disabled={disabled || value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-fg hover:bg-elevated active:scale-95 disabled-dim-ghost disabled:cursor-not-allowed font-mono text-base font-semibold transition-[background-color,transform] focus-ring hit44"
        >
          −
        </button>
        <span className="w-10 text-center text-sm font-mono font-bold text-fg tabular-nums">
          {value}
        </span>
        <button
          type="button"
          aria-label={`Increase ${label.toLowerCase()}`}
          disabled={disabled || value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-fg hover:bg-elevated active:scale-95 disabled-dim-ghost disabled:cursor-not-allowed font-mono text-base font-semibold transition-[background-color,transform] focus-ring hit44"
        >
          +
        </button>
      </div>
    </div>
  )
}

function TimeSelect({
  value,
  options,
  onChange,
  disabled,
  label,
  className = '',
}: {
  value: string
  options: string[]
  onChange: (v: string) => void
  disabled: boolean
  label: string
  className?: string
}) {
  return (
    <Select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      className={`font-mono tabular-nums ${className}`.trim()}
    >
      {options.map((o) => (
        <option key={o} value={o}>{o}</option>
      ))}
    </Select>
  )
}

function CourtTimeline({
  courtTimes,
  slotMinutes,
  courtNames = [],
}: {
  courtTimes: { start: string; end: string }[]
  slotMinutes: number
  courtNames?: string[]
}) {
  if (courtTimes.length === 0) return null

  const allMins = courtTimes.flatMap((ct) => [timeToMinutes(ct.start), timeToMinutes(ct.end)])
  const earliest = Math.min(...allMins)
  const latest = Math.max(...allMins)
  const span = latest - earliest
  if (span <= 0) return null

  const step = span >= 180 ? 60 : 30
  const tickCount = Math.floor(span / step) + 1
  const ticks = Array.from({ length: tickCount }, (_, i) => earliest + i * step)
  if (ticks[ticks.length - 1] < latest) ticks.push(latest)

  return (
    <div className="border-t border-border-subtle bg-elevated/30 px-4 py-3 flex flex-col gap-2">
      <div className="relative ml-12 h-4">
        {ticks.map((tick, idx) => {
          const pct = ((tick - earliest) / span) * 100
          const alignClass =
            idx === 0
              ? 'translate-x-0'
              : idx === ticks.length - 1
                ? '-translate-x-full'
                : '-translate-x-1/2'
          return (
            <span
              key={tick}
              className={`absolute text-2xs font-mono text-fg-dim tabular-nums ${alignClass}`}
              style={{ left: `${pct}%` }}
            >
              {minutesToTime(tick)}
            </span>
          )
        })}
      </div>
      <div className="flex flex-col gap-1.5">
        {courtTimes.map((ct, i) => {
          const startPct = ((timeToMinutes(ct.start) - earliest) / span) * 100
          const endPct = ((timeToMinutes(ct.end) - earliest) / span) * 100
          const slots = Math.max(0, Math.floor((timeToMinutes(ct.end) - timeToMinutes(ct.start)) / slotMinutes))
          return (
            <div key={i} className="flex items-center gap-2">
              <span className="text-2xs font-mono text-fg-dim w-10 truncate shrink-0">
                {courtLabel(courtNames, i)}
              </span>
              <div className="flex-1 relative h-5 bg-ground border border-border-subtle rounded-lg overflow-hidden">
                <div
                  className="absolute inset-y-0 rounded-lg bg-accent/20 border border-accent/40 flex items-center justify-center px-1"
                  style={{ left: `${startPct}%`, width: `${endPct - startPct}%` }}
                >
                  <span className="text-2xs font-mono text-accent font-semibold tabular-nums truncate">
                    {t('legacy.setup.gameCount', { count: slots, plural: slots !== 1 ? 's' : '' })}
                  </span>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── page ──────────────────────────────────────────────────────────────────────

function toScoring(preset: ScoringPreset): SessionScoring {
  return {
    preset: preset.id,
    label: preset.label,
    gamesToWin: preset.gamesToWin,
    pointsToWin: preset.pointsToWin,
    winBy: preset.winBy,
    maxPoints: preset.maxPoints,
    deuceAt: preset.deuceAt,
    changeEndsAt: preset.changeEndsAt,
  }
}

function formatSummary(preset: ScoringPreset): string {
  const head = preset.gamesToWin === 1
    ? `One game to ${preset.pointsToWin}`
    : `Best of ${2 * preset.gamesToWin - 1} · first to ${preset.pointsToWin}`
  const deuce = preset.deuceAt !== null ? ` · deuce ${preset.deuceAt}` : ''
  const cap = preset.maxPoints !== preset.pointsToWin ? ` · cap ${preset.maxPoints}` : ''
  return head + deuce + cap
}

export default function SetupPage() {
  const session = useStore((s) => s.session)
  const setCourts = useStore((s) => s.setCourts)
  const setSessionStart = useStore((s) => s.setSessionStart)
  const setSlotMinutes = useStore((s) => s.setSlotMinutes)
  const setCourtTime = useStore((s) => s.setCourtTime)
  const setCourtName = useStore((s) => s.setCourtName)
  const setPlayerCount = useStore((s) => s.setPlayerCount)
  const setTitle = useStore((s) => s.setTitle)
  const setDate = useStore((s) => s.setDate)
  const setScoringPreset = useStore((s) => s.setScoringPreset)
  const lockSession = useStore((s) => s.lockSession)
  const resetSession = useStore((s) => s.resetSession)
  const navigate = useNavigate()
  const slug = useLegacySlug()
  const titleId = useId()
  const dateId = useId()
  const startId = useId()

  const [presets, setPresets] = useState<ScoringPreset[]>([])
  const [defaultPreset, setDefaultPreset] = useState('')
  const [openedOn] = useState(() => useStore.getState().session.date)

  useEffect(() => {
    if (slug === '') return
    let active = true
    fetchCommunityConfigBundle(slug)
      .then(({ presets: list, config }) => {
        if (!active) return
        setPresets(list)
        const fallback = config['session.default_scoring_preset']?.value
        setDefaultPreset(typeof fallback === 'string' ? fallback : '')
        const zone = config['community.default_timezone']?.value
        setActiveTimeZone(typeof zone === 'string' ? zone : null)
        if (useStore.getState().session.date === openedOn) setDate(todayLocal())
      })
      .catch(() => { if (active) setPresets([]) })
    return () => { active = false }
  }, [slug, openedOn, setDate])

  useEffect(() => {
    if (session.scoring !== undefined || presets.length === 0) return
    const chosen = presets.find((preset) => preset.id === defaultPreset) ?? presets[0]
    setScoringPreset(toScoring(chosen))
  }, [presets, defaultPreset, session.scoring, setScoringPreset])

  const sessionStartMin = timeToMinutes(session.sessionStart)
  const startOpts = timeOptions(6 * 60, 22 * 60)
  const courtStartOpts = timeOptions(sessionStartMin, 22 * 60)

  const minPlayersNeeded = session.courts * 4
  const courtError =
    session.playerCount < minPlayersNeeded
      ? `Need at least ${minPlayersNeeded} players for ${session.courts} courts — add more or reduce courts.`
      : null

  const titleLength = session.title.trim().length
  const canLock = !courtError && titleLength > 0 && titleLength <= 120 &&
    session.date !== ''
  const totalGames = selectTotalGames(session)

  function handleLock() {
    lockSession()
    void navigate('/session/players')
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-col gap-1">
        <h1 className="text-lg font-bold tracking-tight text-fg sm:text-xl">{t('wizard.setup.title')}</h1>
        <p className="text-fg-dim text-sm">{t('legacy.setup.subtitle')}</p>
      </div>

      {/* Section 1: Session Identity — flat on ground, full-width title so placeholder never clips */}
      <div className="flex flex-col gap-3">
        <Field label={t('wizard.setup.titleLabel')} id={titleId}>
          <Input
            type="text"
            value={session.title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder={t('legacy.placeholder.sessionTitle')}
            disabled={session.locked}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('tournaments.column.date')} id={dateId}>
            <Input
              type="date"
              value={session.date}
              onChange={(e) => setDate(e.target.value)}
              disabled={session.locked}
              className="font-mono tabular-nums"
            />
          </Field>
          <Field label={t('wizard.setup.sessionStart')} id={startId}>
            <TimeSelect
              value={session.sessionStart}
              options={startOpts}
              onChange={setSessionStart}
              disabled={session.locked}
              label="Session start time"
            />
          </Field>
        </div>
      </div>

      {/* Section 2: Match Format — FigCraft v4.1 grouped hairline vertical radio list */}
      {presets.length > 0 && (
        <fieldset className="flex flex-col gap-2" disabled={session.locked}>
          <legend className="text-xs font-medium text-fg-dim px-1">{t('legacy.setup.format')}</legend>
          <Card variant="flush" radius="xl">
            <div className="divide-y divide-border-subtle">
              {presets.map((preset) => {
                const selected = session.scoring?.preset === preset.id
                return (
                  <label
                    key={preset.id}
                    className={`flex min-h-11 cursor-pointer items-center gap-3 px-4 py-3 transition-colors ${
                      selected ? 'bg-accent/8' : 'hover:bg-elevated/50'
                    } ${session.locked ? 'cursor-not-allowed opacity-40' : ''}`}
                  >
                    <Radio
                      name="scoringPreset"
                      value={preset.id}
                      checked={selected}
                      onChange={() => setScoringPreset(toScoring(preset))}
                      disabled={session.locked}
                      className="h-4 w-4 shrink-0"
                    />
                    <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                      <span className={`text-sm leading-snug ${selected ? 'font-semibold text-fg' : 'font-medium text-fg'}`}>
                        {preset.label}
                      </span>
                      <span className="text-xs text-fg-dim leading-snug">
                        {formatSummary(preset)}
                      </span>
                    </div>
                  </label>
                )
              })}
            </div>
          </Card>
        </fieldset>
      )}

      {/* Section 3: Capacity & Duration — Apple Settings grouped hairline rows */}
      <section className="flex flex-col gap-2">
        <Card variant="flush" radius="xl">
          <div className="divide-y divide-border-subtle">
            <StepperRow
              label="Players"
              value={session.playerCount}
              min={4}
              max={60}
              onChange={setPlayerCount}
              disabled={session.locked}
            />
            <StepperRow
              label="Courts"
              value={session.courts}
              min={1}
              max={6}
              onChange={setCourts}
              disabled={session.locked}
            />
            <div className="flex min-h-11 items-center justify-between gap-3 px-4 py-2.5">
              <span className="text-sm font-medium text-fg">{t('wizard.setup.duration')}</span>
              <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-ground p-0.5">
                {DURATION_OPTIONS.map((d) => {
                  const active = session.slotMinutes === d
                  return (
                    <button
                      key={d}
                      type="button"
                      disabled={session.locked}
                      onClick={() => setSlotMinutes(d)}
                      aria-pressed={active}
                      className={`min-h-11 min-w-11 px-2.5 rounded-lg text-xs font-mono tabular-nums font-medium transition-colors focus-ring disabled:cursor-not-allowed ${
                        active
                          ? 'bg-elevated text-accent font-semibold border border-accent/40'
                          : 'text-fg-dim hover:text-fg border border-transparent'
                      }`}
                    >
                      {t('wizard.setup.minutes', { n: d })}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </Card>
      </section>

      {/* Section 4: Courts & Hours + Integrated Timeline */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-medium text-fg-dim">{t('wizard.setup.courtHours')}</span>
          <span className="text-2xs font-mono text-fg-dim tabular-nums">
            {t('legacy.setup.gameCount', { count: totalGames, plural: totalGames !== 1 ? 's' : '' })}
          </span>
        </div>
        <Card variant="flush" radius="xl">
          <div className="divide-y divide-border-subtle">
            {session.courtTimes.map((ct, i) => {
              const slots = Math.max(0, Math.floor((timeToMinutes(ct.end) - timeToMinutes(ct.start)) / session.slotMinutes))
              const endMin = Math.ceil((timeToMinutes(ct.start) + session.slotMinutes) / 60) * 60
              const endOpts = timeOptions(endMin, 23 * 60)
              return (
                <div
                  key={i}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 px-4 py-2.5 sm:flex sm:flex-row sm:items-center"
                >
                  <Input
                    value={session.courtNames?.[i] ?? ''}
                    onChange={(e) => setCourtName(i, e.target.value)}
                    disabled={session.locked}
                    placeholder={courtLabel(session.courtNames, i)}
                    aria-label={`Court ${i + 1} name`}
                    className="w-full min-w-0 px-2.5 text-sm font-medium sm:w-24 sm:shrink-0"
                  />
                  <span className="text-xs font-mono text-fg-dim tabular-nums shrink-0 sm:order-3 sm:ml-auto">
                    {t('legacy.setup.gameCount', { count: slots, plural: slots !== 1 ? 's' : '' })}
                  </span>
                  <div className="col-span-2 flex items-center gap-1.5 sm:order-2 sm:col-span-1">
                    <TimeSelect
                      value={ct.start}
                      options={courtStartOpts}
                      onChange={(v) => setCourtTime(i, v, ct.end)}
                      disabled={session.locked}
                      label={`Court ${i + 1} start time`}
                      className="w-full min-w-0 flex-1 px-2 text-xs sm:w-auto sm:flex-none"
                    />
                    <span className="text-fg-dim text-xs shrink-0" aria-hidden="true">→</span>
                    <TimeSelect
                      value={ct.end}
                      options={endOpts}
                      onChange={(v) => setCourtTime(i, ct.start, v)}
                      disabled={session.locked}
                      label={`Court ${i + 1} end time`}
                      className="w-full min-w-0 flex-1 px-2 text-xs sm:w-auto sm:flex-none"
                    />
                  </div>
                </div>
              )
            })}
          </div>
          <CourtTimeline courtTimes={session.courtTimes} slotMinutes={session.slotMinutes} courtNames={session.courtNames ?? []} />
        </Card>
      </section>

      {/* Validation & Summary + Primary CTA */}
      <div className="flex flex-col gap-3">
        <Card padding="none" radius="xl" className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-xs font-medium text-fg-dim">{t('wizard.setup.totalGames')}</span>
            <p className="text-xs font-mono tabular-nums text-fg-dim leading-snug">
              {t('legacy.setup.courtSummary', { courts: session.courts, plural: session.courts > 1 ? 's' : '', games: totalGames })}
              <PlaysPerPlayer totalGames={totalGames} playerCount={session.playerCount} />
            </p>
          </div>
          <span className="text-xl font-mono font-bold text-accent tabular-nums shrink-0">{totalGames}</span>
        </Card>

        {courtError && !session.locked && (
          <div className="flex items-center gap-2 p-3 bg-error/10 border border-error/30 rounded-xl text-error text-sm">
            <Icon name="alert" size={16} className="shrink-0" />
            <ErrorText inherit as="span">{courtError}</ErrorText>
          </div>
        )}

        {!session.locked && (!session.title.trim() || !session.date) && !courtError && (
          <p className="text-xs text-fg-dim px-1">{t('wizard.setup.required')}</p>
        )}

        {session.locked ? (
          <div className="flex items-center gap-3 px-4 py-2.5 bg-success/10 border border-success/30 rounded-xl text-success text-sm">
            <Icon name="check" size={16} className="shrink-0" />
            <span>{t('wizard.setup.locked')}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={resetSession}
              className="ml-auto text-error hover:text-error"
            >
              {t('legacy.resetAll')}
            </Button>
          </div>
        ) : null}
      </div>

      <WizardCta>
        {session.locked ? (
          <Button className="w-full" onClick={() => void navigate('/session/players')}>
            {t('wizard.setup.nextPlayers')}
          </Button>
        ) : (
          <Button
            className="w-full"
            onClick={handleLock}
            disabled={!canLock}
          >
            {t('wizard.setup.start')}
          </Button>
        )}
      </WizardCta>
    </div>
  )
}
