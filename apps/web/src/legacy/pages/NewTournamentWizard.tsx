import { useMemo, useState } from 'react'
import { useLegacySlug, useNavigate, useParams } from '../router'
import { useCreateTournament } from '../queries'
import { shuffle } from '../utils/array'
import { todayLocal } from '../utils/time'
import { communityTimeZone, useCommunityConfig } from '../../community/useCommunityConfig'
import {
  GROUP_IDS,
  EMPTY_GROUPS,
  generateGroupMatches,
  initKnockoutMatches,
  propagateBracket,
  assignGroupPics,
  type TournamentSnapshot,
  type TournamentPair,
  type GroupId,
} from '../utils/tournament'
import { TEAM_CLASSES, TEAM_NAMES, type TeamClass } from '../utils/teamTournament'
import { t } from '../../i18n'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { ErrorText } from '../../components/ErrorText'
import { Field, Input, Select } from '../../components/Field'

const PAIR_COUNT = 16
const emptyPair = () => ({ a: '', b: '' })

/**
 * Wizard tournament — bercabang per format:
 * - classic (default): 16 pairs → 4 groups → create
 * - team: 6 teams × 6 classes → create (the draw follows on match day)
 */
export default function NewTournamentWizard() {
  const { format = '' } = useParams()

  if (format === 'team') {
    return <TeamWizard />
  }
  return <ClassicWizard />
}

// ── Team wizard: identity → roster (nama + tier + named-team) → create ───────

const TEAM_IDS = ['t1', 't2', 't3', 't4', 't5', 't6'] as const
// In the wizard, index t1..t6 = index of the NAMED TEAM (TEAM_NAMES order). Final slots
// (Team 1..6) are set by hand during the match-day draw on the tournament page.
const TEAM_COUNT = 6

type TeamId = typeof TEAM_IDS[number]
type TeamPlayer = { name: string; cls: TeamClass; team: TeamId }

const initialPlayers = (): TeamPlayer[] =>
  Array.from({ length: 36 }, (_, i) => ({
    name: '',
    team: TEAM_IDS[Math.floor(i / TEAM_COUNT)],
    cls: TEAM_CLASSES[i % TEAM_COUNT],
  }))

function TeamWizard() {
  const navigate = useNavigate()
  const { mutate: create, isPending } = useCreateTournament()

  const [step, setStep] = useState(1)
  const [name, setName] = useState('')
  const slug = useLegacySlug()
  const { config } = useCommunityConfig(slug)
  // Unset until the user types; the default follows the community's zone as soon
  // as the config has loaded, instead of being fixed at mount.
  const [dateEdit, setDate] = useState<string | null>(null)
  const date = dateEdit ?? todayLocal(communityTimeZone(config))
  const [players, setPlayers] = useState(initialPlayers)
  const [teams, setTeams] = useState<{ id: string; name: string; players: { name: string; cls: TeamClass }[] }[]>([])
  const [createError, setCreateError] = useState<string | null>(null)

  // enforce: all names filled, 6 per class, and 1 per team per class
  const namesComplete = players.every((p) => p.name.trim() !== '')
  const classCount = TEAM_CLASSES.map((c) => players.filter((p) => p.cls === c).length)
  const classesBalanced = classCount.every((n) => n === TEAM_COUNT)
  // check that every team×class combination has exactly 1 player
  const teamClassMatrix = TEAM_IDS.map((t) =>
    TEAM_CLASSES.map((c) => players.filter((p) => p.team === t && p.cls === c).length)
  )
  const matrixBalanced = teamClassMatrix.every((row) => row.every((n) => n === 1))

  const updatePlayer = (i: number, patch: Partial<{ name: string; cls: TeamClass; team: typeof TEAM_IDS[number] }>) => {
    setPlayers((prev) => prev.map((p, idx) => (idx === i ? { ...p, ...patch } : p)))
  }

  const formTeams = () => {
    // Build the teams from the manual data (not random)
    const next = Array.from({ length: TEAM_COUNT }, (_, i) => ({
      id: TEAM_IDS[i],
      // Default team name (canonical, in slot order). Mapping names to final slots
      // is done by hand on match day on the tournament page (not in the wizard).
      name: TEAM_NAMES[i],
      players: [] as { name: string; cls: TeamClass }[],
    }))
    for (const p of players) {
      const teamIdx = TEAM_IDS.indexOf(p.team as typeof TEAM_IDS[number])
      if (teamIdx >= 0 && p.name.trim()) {
        next[teamIdx].players.push({ name: p.name.trim(), cls: p.cls })
      }
    }
    // sort players within each team by class order
    const classOrder = Object.fromEntries(TEAM_CLASSES.map((c, i) => [c, i]))
    for (const t of next) {
      t.players.sort((a, b) => (classOrder[a.cls] ?? 0) - (classOrder[b.cls] ?? 0))
    }
    setTeams(next)
  }

  const handleCreate = () => {
    if (!name.trim() || teams.length !== TEAM_COUNT || teams.some((t) => t.players.length !== TEAM_COUNT)) return
    setCreateError(null)
    create(
      {
        format: 'team',
        name: name.trim(),
        date,
        teams: teams.map((t) => ({ id: t.id, name: t.name, players: t.players })),
        matches: [], // the draw follows on match day
      },
      {
        onSuccess: ({ id }) => void navigate(`/tournaments/${id}`),
        onError: (err) => {
          console.error('create team tournament failed', err)
          setCreateError(t('tournament.error.invalid'))
        },
      },
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold tracking-tight text-fg sm:text-xl">{t('legacy.wizard.teamTitle')}</h1>
        <span className="text-xs font-mono tabular-nums text-fg-dim">{step} · {['Setup', 'Players', 'Teams'][step - 1]}</span>
      </div>

      {step === 1 && (
        <div className="flex flex-col gap-3">
          <Field label={t('tournament.name')}>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('legacy.placeholder.teamTournamentName')}
            />
          </Field>
          <Field label={t('tournaments.column.date')}>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="font-mono tabular-nums" />
          </Field>
          <Button
            className="mt-2 w-full font-bold"
            onClick={() => setStep(2)}
            disabled={!name.trim()}
          >
            {t('legacy.next')}
          </Button>
        </div>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-2.5">
          <p className="text-xs font-mono tabular-nums text-fg-dim">
            {t('legacy.wizard.teamMeta', { classes: TEAM_CLASSES.map((c, i) => `${c}=${classCount[i]}`).join(' · ') })}<span className={classesBalanced && matrixBalanced ? ' text-success' : ' text-warning'}>
              {classesBalanced && matrixBalanced ? ' ✓' : ' (need 6 per class, 1 per team×class)'}
            </span>
          </p>
          <Card variant="flush" radius="xl" className="divide-y divide-border-subtle">
            {players.map((p, i) => (
              <div key={i} className="flex items-center gap-1.5 px-3 py-2">
                <span className="w-6 text-xs font-mono tabular-nums text-fg-dim shrink-0">{i + 1}</span>
                <Input
                  value={p.name}
                  onChange={(e) => updatePlayer(i, { name: e.target.value })}
                  placeholder={`${TEAM_NAMES[TEAM_IDS.indexOf(p.team)]} (${p.cls})`}
                  aria-label={`${t('team.player')} ${i + 1}`}
                  className="flex-1 px-2 text-sm"
                />
                <Select
                  value={p.cls}
                  onChange={(e) => updatePlayer(i, { cls: e.target.value as TeamClass })}
                  className="w-14 shrink-0 px-1.5 text-xs sm:w-16"
                  aria-label={t('team.class')}
                >
                  {TEAM_CLASSES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Select>
                <Select
                  value={p.team}
                  onChange={(e) => updatePlayer(i, { team: e.target.value as TeamId })}
                  className="w-24 shrink-0 px-2 text-xs sm:w-28 md:w-32"
                  aria-label={t('team.team')}
                >
                  {TEAM_IDS.map((t, idx) => (
                    <option key={t} value={t}>{TEAM_NAMES[idx]}</option>
                  ))}
                </Select>
              </div>
            ))}
          </Card>
          <div className="mt-1 flex gap-2">
            <Button variant="secondary" onClick={() => setStep(1)}>
              {t('wizard.back')}
            </Button>
            <Button
              className="flex-1 font-bold"
              onClick={() => { formTeams(); setStep(3) }}
              disabled={!namesComplete || !classesBalanced || !matrixBalanced}
            >
              {t('legacy.next')}
            </Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-fg-dim">{t('legacy.wizard.teamRosterHint')}</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={formTeams}
            >
              {t('legacy.refresh')}
            </Button>
          </div>
          {teams.length === 0 && (
            <p className="text-xs text-fg-dim">
              {t('legacy.teamDataHint')}
            </p>
          )}
          <div className="flex flex-col gap-2.5">
            {teams.map((tm, i) => (
              <Card radius="xl" key={tm.id} className="overflow-hidden">
                <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border-subtle">
                  <span className="flex-1 text-sm font-semibold text-fg">{TEAM_NAMES[i]}</span>
                  <span className="text-xs font-mono tabular-nums font-medium text-fg-dim">
                    {tm.players.length}/{TEAM_COUNT}
                  </span>
                </div>
                <div className="px-3 py-2 flex flex-wrap gap-x-3 gap-y-1">
                  {tm.players.map((p) => (
                    <span key={p.cls} className="text-xs text-fg-dim font-sans">
                      <span className="font-mono font-semibold text-fg-dim">{p.cls}</span> {p.name}
                    </span>
                  ))}
                </div>
              </Card>
            ))}
          </div>
          {createError && (
            <div className="rounded-xl border border-error/30 bg-error/10 p-3">
              <ErrorText>{createError}</ErrorText>
            </div>
          )}
          <div className="mt-1 flex gap-2">
            <Button variant="secondary" onClick={() => setStep(2)}>
              {t('wizard.back')}
            </Button>
            <Button
              className="flex-1 font-bold"
              loading={isPending}
              onClick={handleCreate}
              disabled={teams.length !== TEAM_COUNT || teams.some((tm) => tm.players.length !== TEAM_COUNT)}
            >
              {t('tournaments.create')}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function ClassicWizard() {
  const navigate = useNavigate()
  const { mutate: create, isPending } = useCreateTournament()

  const [step, setStep] = useState(1)
  const [name, setName] = useState('')
  const slug = useLegacySlug()
  const { config } = useCommunityConfig(slug)
  // Unset until the user types; the default follows the community's zone as soon
  // as the config has loaded, instead of being fixed at mount.
  const [dateEdit, setDate] = useState<string | null>(null)
  const date = dateEdit ?? todayLocal(communityTimeZone(config))
  const [pairs, setPairs] = useState(() => Array.from({ length: PAIR_COUNT }, emptyPair))
  const [groups, setGroups] = useState<Record<GroupId, string[]>>(() => ({ ...EMPTY_GROUPS }))
  const [createError, setCreateError] = useState<string | null>(null)

  const pairsComplete = pairs.every((p) => p.a.trim() !== '' && p.b.trim() !== '')
  const groupsFull = GROUP_IDS.every((g) => groups[g].length === 4)

  const drawGroups = () => {
    const ids = shuffle(pairs.map((_, i) => `p${i + 1}`))
    const next: Record<GroupId, string[]> = { ...EMPTY_GROUPS }
    for (const g of GROUP_IDS) next[g] = []
    ids.forEach((id, idx) => {
      next[GROUP_IDS[Math.floor(idx / 4)]].push(id)
    })
    setGroups(next)
  }

  const updatePair = (i: number, key: 'a' | 'b', value: string) => {
    setPairs((prev) => prev.map((p, idx) => (idx === i ? { ...p, [key]: value } : p)))
  }

  const handleCreate = () => {
    if (!name.trim() || !pairsComplete || !groupsFull) return
    setCreateError(null)
    const pairsData: TournamentPair[] = pairs.map((p, i) => ({
      id: `p${i + 1}`,
      name: `${p.a.trim()} & ${p.b.trim()}`,
    }))
    const groupMatches = GROUP_IDS.flatMap((g) => generateGroupMatches(g, groups[g]))
    const allMatches = [...groupMatches, ...initKnockoutMatches()]
    const propagated = propagateBracket(allMatches, groups)
    const matches = assignGroupPics(pairsData, groups, propagated)
    const snapshot: TournamentSnapshot = {
      format: 'classic',
      name: name.trim(),
      date,
      pairs: pairsData,
      groups,
      matches,
    }
    create(snapshot, {
      onSuccess: ({ id }) => {
        void navigate(`/tournaments/${id}`)
      },
      onError: (err) => {
        console.error('create tournament failed', err)
        setCreateError(t('tournament.error.invalid'))
      },
    })
  }

  const groupNames = useMemo(() => {
    const nameOf = (id: string) => {
      const idx = Number(id.slice(1)) - 1
      return pairs[idx] ? `${pairs[idx].a.trim()} & ${pairs[idx].b.trim()}` : id
    }
    const out: Record<GroupId, string[]> = { ...EMPTY_GROUPS }
    for (const g of GROUP_IDS) out[g] = groups[g].map(nameOf)
    return out
  }, [groups, pairs])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold tracking-tight text-fg sm:text-xl">{t('legacy.wizard.classicTitle')}</h1>
        <span className="text-xs font-mono tabular-nums text-fg-dim">{step} · {['Setup', 'Pairs', 'Draw'][step - 1]}</span>
      </div>

      {step === 1 && (
        <div className="flex flex-col gap-3">
          <Field label={t('tournament.name')}>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('legacy.placeholder.tournamentName')}
            />
          </Field>
          <Field label={t('tournaments.column.date')}>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="font-mono tabular-nums" />
          </Field>
          <Button
            className="mt-2 w-full font-bold"
            onClick={() => setStep(2)}
            disabled={!name.trim()}
          >
            {t('legacy.next')}
          </Button>
        </div>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-fg-dim">
              {t('legacy.wizard.addPrefix')}{' '}<span className="font-mono tabular-nums text-accent">{PAIR_COUNT}</span> {' '}{t('legacy.wizard.addSuffix')}</p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setPairs(Array.from({ length: PAIR_COUNT }, emptyPair))}
            >
              {t('legacy.reset')}
            </Button>
          </div>
          <Card variant="flush" radius="xl" className="divide-y divide-border-subtle">
            {pairs.map((p, i) => (
              <div key={i} className="flex items-center gap-2 px-3 py-2">
                <span className="w-6 text-xs font-mono tabular-nums text-fg-dim shrink-0">{i + 1}</span>
                <Input
                  value={p.a}
                  onChange={(e) => updatePair(i, 'a', e.target.value)}
                  placeholder={t('legacy.placeholder.player1')}
                  className="flex-1 px-2.5 text-sm"
                  aria-label={`${t('legacy.placeholder.player1')} ${i + 1}`}
                />
                <span className="text-fg-dim text-xs shrink-0">&</span>
                <Input
                  value={p.b}
                  onChange={(e) => updatePair(i, 'b', e.target.value)}
                  placeholder={t('legacy.placeholder.player2')}
                  className="flex-1 px-2.5 text-sm"
                  aria-label={`${t('legacy.placeholder.player2')} ${i + 1}`}
                />
              </div>
            ))}
          </Card>
          <div className="mt-1 flex gap-2">
            <Button variant="secondary" onClick={() => setStep(1)}>
              {t('wizard.back')}
            </Button>
            <Button
              className="flex-1 font-bold"
              onClick={() => setStep(3)}
              disabled={!pairsComplete}
            >
              {t('legacy.next')}
            </Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-fg-dim">{t('legacy.wizard.drawSummary')}</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={drawGroups}
            >
              {t('legacy.reDraw')}
            </Button>
          </div>
          {!groupsFull && (
            <p className="text-xs text-fg-dim">
              {t('legacy.wizard.clickPrefix')}{' '}<span className="text-accent">{t('legacy.reDraw')}</span> {' '}{t('legacy.wizard.redrawHint')}</p>
          )}
          <div className="flex flex-col gap-2.5">
            {GROUP_IDS.map((g) => (
              <Card variant="flush" radius="xl" key={g}>
                <div className="px-3 py-1.5 border-b border-border-subtle text-xs font-medium text-fg-dim">
                  {t('classic.group', { group: g })}</div>
                {groupNames[g].map((n, i) => (
                  <div key={i} className="px-3 py-2 border-b border-border-subtle/50 last:border-0 text-sm text-fg truncate">
                    {n}
                  </div>
                ))}
              </Card>
            ))}
          </div>
          {createError && (
            <div className="rounded-xl border border-error/30 bg-error/10 p-3">
              <ErrorText>{createError}</ErrorText>
            </div>
          )}
          <div className="mt-1 flex gap-2">
            <Button variant="secondary" onClick={() => setStep(2)}>
              {t('wizard.back')}
            </Button>
            <Button
              className="flex-1 font-bold"
              loading={isPending}
              onClick={handleCreate}
              disabled={!groupsFull}
            >
              {t('tournaments.create')}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
