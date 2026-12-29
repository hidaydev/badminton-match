import { useState, useRef, useEffect, useMemo } from 'react'
import type { Gender, Tier, Player } from '../types'
import { useStore } from '../store'
import { useNavigate } from '../router'
import { isPlaceholderName } from '../utils/placeholders'
import { useListPlayers } from '../queries'
import { listSessions, getSession } from '../queries/endpoints'
import { t } from '../../i18n'

function parsePlayerList(raw: string): string[] {
  return raw
    .split('\n')
    .map((line) =>
      line
        .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
        .replace(/[\u{1F000}-\u{1FFFF}]/gu, '')
        .replace(/[\u2000-\u206F]/gu, '')
        .replace(/[\u2700-\u27BF]/gu, '')
        .replace(/^\s*\d+\s*[.)]\s*/, '')
        .replace(/(?:✅|✔|☑️|\s)+$/gu, '')
        .trim()
    )
    .filter((name) => name.length > 0)
}

import { TIER_LABELS, TIER_BADGE_COLORS, TIER_ACTIVE, TIER_NAMES, TIERS } from '../config/tiers'
import Icon from '../../components/Icon'
import { Button, IconButton } from '../../components/Button'
import { PAGE_TITLE } from '../../components/PageHeader'
import { Chip } from '../../components/Chip'
import { EmptyState } from '../../components/EmptyState'
import { Card } from '../../components/Card'
import { Input, SearchInput } from '../../components/Field'
import { WizardCta } from '../components/wizard/WizardCta'

// Convert canonical tier string (D..A+) to numeric (1..8)
function tierStringToNumber(tier: string): Tier {
  const map: Record<string, Tier> = { 'D': 1, 'D+': 2, 'C': 3, 'C+': 4, 'B': 5, 'B+': 6, 'A': 7, 'A+': 8 }
  return map[tier.toUpperCase()] ?? 2
}

function TierBadge({ tier }: { tier: Tier }) {
  return (
    <span className={`inline-flex items-center justify-center w-6 h-6 rounded-lg border text-xs font-bold ${TIER_BADGE_COLORS[tier] ?? TIER_BADGE_COLORS[3]}`}>
      {TIER_LABELS[tier] ?? tier}
    </span>
  )
}

// ── Shared pickers ────────────────────────────────────────────────────────────
function GenderToggle({ value, onChange }: { value: Gender; onChange: (g: Gender) => void }) {
  return (
    <div className="flex shrink-0 gap-1">
      {(['M', 'F'] as Gender[]).map((g) => (
        <Chip key={g} size="sm" selected={value === g} onClick={() => onChange(g)} className="min-w-8 px-2">
          {g}
        </Chip>
      ))}
    </div>
  )
}

function TierToggle({ value, onChange }: { value: Tier; onChange: (t: Tier) => void }) {
  return (
    // Eight chips do not fit one line at 360 with the name and the remove
    // button, so the group takes its own line below `sm` and wraps there.
    <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-nowrap">
      {TIERS.map((t) => (
        <Chip key={t} size="sm" selected={value === t} onClick={() => onChange(t)} className="min-w-11">
          {TIER_LABELS[t]}
        </Chip>
      ))}
    </div>
  )
}

// ── Inline editable row ───────────────────────────────────────────────────────
function PlayerRow({ player, onRemove, isRegistered, ambiguousMatches }: { 
  player: Player; 
  onRemove: () => void;
  isRegistered: boolean;
  ambiguousMatches?: Array<{ name: string; gender: Gender; tier: Tier }>;
}) {
  const updatePlayer = useStore((s) => s.updatePlayer)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(player.name)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing])

  function save() {
    const trimmed = name.trim()
    if (trimmed) updatePlayer(player.id, { name: trimmed })
    else setName(player.name)
    setEditing(false)
  }

  return (
    <div className="flex flex-col gap-1.5">
      {/* Player row inside grouped tier hairline card */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        {/* Avatar */}
        <div className="w-7 h-7 rounded-lg bg-elevated border border-border-subtle flex items-center justify-center text-xs font-mono font-bold text-fg-dim shrink-0">
          {player.name[0].toUpperCase()}
        </div>

        {/* Name — click to edit */}
        {editing ? (
          <Input
            ref={inputRef}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { setName(player.name); setEditing(false) } }}
            className="flex-1 px-2"
            aria-label={t('players.add.name')}
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="min-w-0 flex-1 min-h-11 text-left break-words text-fg font-medium text-sm hover:text-accent transition-colors focus-ring"
          >
            {player.name}
            {isPlaceholderName(player.name) && (
              <span className="ml-2 text-2xs font-mono font-bold text-warning bg-warning/10 border border-warning/30 rounded-lg px-1.5 py-0.5">
                {t('wizard.players.tbd')}</span>
            )}
          </button>
        )}

        {/* Gender picker */}
        <GenderToggle value={player.gender} onChange={(g) => updatePlayer(player.id, { gender: g })} />

        {/* Tier: read-only badge for a registered player, picker for a new player */}
        {isRegistered ? (
          <span className={`inline-flex items-center justify-center min-w-8 h-8 text-xs font-mono font-bold rounded-lg ${TIER_ACTIVE[player.tier]}`}>
            {TIER_LABELS[player.tier]}
          </span>
        ) : (
          <TierToggle value={player.tier} onChange={(t) => updatePlayer(player.id, { tier: t })} />
        )}

        {/* Delete */}
        <IconButton
          label={t('wizard.players.remove')}
          size="sm"
          onClick={onRemove}
          className="text-fg-dim hover:text-error"
        >
          <Icon name="close" size={14} />
        </IconButton>
      </div>

      {ambiguousMatches && ambiguousMatches.length > 0 && (
        <div className="mx-4 mb-3 bg-warning/10 border border-warning/40 rounded-xl p-3 flex flex-col gap-2 text-xs">
          <span className="text-warning font-semibold flex items-center gap-1">
            {t('legacy.players.ambiguous', { name: player.name, count: ambiguousMatches.length })}</span>
          <div className="flex flex-wrap gap-1.5">
            {ambiguousMatches.map((m) => (
              <Button
                key={m.name}
                variant="secondary"
                size="sm"
                onClick={() => {
                  updatePlayer(player.id, { name: m.name, gender: m.gender, tier: m.tier })
                  setName(m.name)
                }}
                className="gap-1.5 font-normal"
              >
                <span>{m.name}</span>
                <span className="text-2xs text-fg-dim">({TIER_LABELS[m.tier]} · {m.gender})</span>
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Add player row ────────────────────────────────────────────────────────────
function AddPlayerRow({ onAdd, onCancel, canonicalPlayers }: { 
  onAdd: (name: string, gender: Gender, tier: Tier) => void; 
  onCancel: () => void;
  canonicalPlayers: Map<string, { gender: Gender; tier: Tier }>;
}) {
  const [name, setName] = useState('')
  const [gender, setGender] = useState<Gender>('M')
  const [tier, setTier] = useState<Tier>(2)

  // Auto-fill gender & tier when name matches a canonical player
  function handleNameChange(value: string) {
    setName(value)
    const normalized = value.trim().toLowerCase()
    const match = canonicalPlayers.get(normalized)
    if (match) {
      setGender(match.gender)
      setTier(match.tier)
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    onAdd(trimmed, gender, tier)
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2 bg-surface border border-accent/60 rounded-xl px-3 py-2.5">
      <div className="w-7 h-7 rounded-lg bg-elevated border border-border-subtle flex items-center justify-center text-fg-dim font-mono text-xs shrink-0">
        ?
      </div>
      {/* Inline add row: the placeholder is the only place a name fits, and the
          form itself is labelled. */}
      <Input
        autoFocus
        value={name}
        onChange={(e) => handleNameChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') onCancel() }}
        placeholder={t('legacy.placeholder.playerName')}
        aria-label={t('legacy.placeholder.playerName')}
        className="flex-1 px-2"
      />
      {/* Gender picker */}
      <GenderToggle value={gender} onChange={setGender} />
      {/* Tier picker */}
      <TierToggle value={tier} onChange={setTier} />
      <Button type="submit" variant="ghost" size="sm" disabled={!name.trim()}>
        {t('legacy.add')}
      </Button>
      <IconButton label={t('wizard.players.addCancel')} size="sm" onClick={onCancel}>
        <Icon name="close" size={14} />
      </IconButton>
    </form>
  )
}

// ── Bulk import ───────────────────────────────────────────────────────────────
function BulkImport({ onClose, existingCount, max, canonicalPlayers }: { 
  onClose: () => void; 
  existingCount: number; 
  max: number;
  canonicalPlayers: Map<string, { gender: Gender; tier: Tier }>;
}) {
  const addPlayers = useStore((s) => s.addPlayers)
  const [text, setText] = useState('')

  const parsed = parsePlayerList(text)
  const available = max - existingCount
  const preview = parsed.slice(0, available)
  const overflow = parsed.length - preview.length

  function handleImport() {
    if (preview.length === 0) return
    addPlayers(preview.map((name) => {
      const match = canonicalPlayers.get(name.toLowerCase())
      return { 
        name, 
        gender: match?.gender ?? 'M', 
        tier: match?.tier ?? 2 
      }
    }))
    onClose()
  }

  return (
    <Card padding="md" radius="xl" className="flex flex-col gap-3 border-border">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-fg">{t('wizard.players.bulkTitle')}</span>
        <IconButton label={t('players.bulkClose')} size="sm" onClick={onClose}>
          <Icon name="close" size={14} />
        </IconButton>
      </div>
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={"1. Rakha ✅\n2. Vina ✅\n3. Fakhri ✅"}
        aria-label={t('wizard.players.bulkTitle')}
        rows={6}
        className="bg-ground border border-border rounded-xl px-3 py-2.5 text-fg placeholder:text-fg-dim text-sm font-sans focus-ring resize-none"
      />
      {preview.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-fg-dim">
            {t('legacy.players.detected', { count: preview.length, plural: preview.length > 1 ? 's' : '', extra: overflow > 0 ? ` (${overflow} skipped — limit reached)` : '' })}</span>
          <div className="flex flex-wrap gap-1.5">
            {preview.map((name) => (
              <span key={name} className="text-xs bg-elevated border border-border-subtle text-fg px-2 py-0.5 rounded-lg">{name}</span>
            ))}
          </div>
          <p className="text-xs text-fg-dim">{t('legacy.players.importDefaults')}</p>
        </div>
      )}
      <div className="flex gap-2">
        <Button
          className="flex-1"
          disabled={preview.length === 0}
          onClick={handleImport}
        >
          {t('wizard.players.import', { count: preview.length > 0 ? preview.length : '' })}</Button>
        <Button variant="secondary" onClick={onClose}>
          {t('legacy.cancel')}
        </Button>
      </div>
    </Card>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function PlayersPage() {
  const players = useStore((s) => s.players)
  const session = useStore((s) => s.session)
  const addPlayer = useStore((s) => s.addPlayer)
  const addPlayers = useStore((s) => s.addPlayers)
  const removePlayer = useStore((s) => s.removePlayer)
  const [showForm, setShowForm] = useState(false)
  const [showBulk, setShowBulk] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [copyingLast, setCopyingLast] = useState(false)
  const navigate = useNavigate()
  // Canonical players for auto-fill, via react-query (same as AdminPlayersPage).
  const { data: canonicalRows } = useListPlayers()
  const { canonicalPlayers, canonicalList } = useMemo(() => {
    const map = new Map<string, { gender: Gender; tier: Tier }>()
    const list: Array<{ name: string; gender: Gender; tier: Tier }> = []
    for (const row of canonicalRows ?? []) {
      // Use tierInduk (canonical tier) if available, fallback to tier (display)
      const canonicalTier = row.tierInduk ? tierStringToNumber(row.tierInduk) : (row.tier || 2)
      const entry = { gender: row.gender as Gender, tier: canonicalTier as Tier }
      map.set(row.name.toLowerCase(), entry)
      list.push({ name: row.name, ...entry })
    }
    return { canonicalPlayers: map, canonicalList: list }
  }, [canonicalRows])

  const selectedNames = useMemo(
    () => new Set(players.map((p) => p.name.trim().toLowerCase())),
    [players],
  )
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return []
    return canonicalList
      .filter((c) => !selectedNames.has(c.name.toLowerCase()) && c.name.toLowerCase().includes(q))
      .slice(0, 6)
  }, [searchQuery, canonicalList, selectedNames])
  const quickRegulars = useMemo(
    () => canonicalList.filter((c) => !selectedNames.has(c.name.toLowerCase())).slice(0, 8),
    [canonicalList, selectedNames],
  )

  const required = session.playerCount
  const isComplete = players.length === required

  async function handleCopyLastSession() {
    if (copyingLast || players.length >= required) return
    setCopyingLast(true)
    try {
      const { items } = await listSessions({ limit: 1 })
      const latest = items[0]
      if (!latest) return
      const snap = await getSession(latest.id)
      if (!snap || snap.players.length === 0) return
      const remaining = required - players.length
      const toAdd = snap.players
        .filter((p) => !selectedNames.has(p.name.trim().toLowerCase()))
        .slice(0, remaining)
        .map((p) => ({ name: p.name, gender: p.gender, tier: p.tier }))
      if (toAdd.length > 0) addPlayers(toAdd)
    } catch {
      // Ignore network errors silently; user can still add players manually.
    } finally {
      setCopyingLast(false)
    }
  }

  function findAmbiguousMatches(name: string, isRegistered: boolean) {
    if (isRegistered) return []
    const norm = name.trim().toLowerCase()
    if (!norm || isPlaceholderName(norm)) return []
    return canonicalList.filter((c) => {
      const cNorm = c.name.toLowerCase()
      return cNorm.startsWith(norm + ' ') || cNorm.startsWith(norm + '(')
    })
  }

  const hasAmbiguous = players.some((p) => findAmbiguousMatches(p.name, canonicalPlayers.has(p.name.toLowerCase())).length > 0)

  function handleAdd(name: string, gender: Gender, tier: Tier) {
    addPlayer({ name, gender, tier })
    setShowForm(false)
  }

  const tierGroups = TIERS.map((t) => ({
    tier: t,
    players: players.filter((p) => p.tier === t),
  }))

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 className={PAGE_TITLE}>{t('nav.players')}</h1>
          <p className="text-fg-dim text-sm">{t('legacy.players.listHint')}</p>
        </div>
        <span className={`text-xs font-mono font-semibold px-2.5 py-1 rounded-full border tabular-nums shrink-0 ${
          isComplete
            ? 'text-success border-success/40 bg-success/10'
            : players.length > required
            ? 'text-error border-error/40 bg-error/10'
            : 'text-fg-dim border-border bg-elevated'
        }`}>
          {players.length}/{required}
        </span>
      </div>

      {/* FigCraft 05.2: Live Club Search + Quick-Add Regulars + Copy Last Session */}
      {canonicalList.length > 0 && players.length < required && (
        <div className="flex flex-col gap-2.5">
          <SearchInput
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('wizard.players.searchPlaceholder')}
            aria-label={t('wizard.players.searchPlaceholder')}
            className="text-sm"
          />

          {searchResults.length > 0 && (
            <Card variant="flush" radius="xl">
              <div className="divide-y divide-border-subtle">
                {searchResults.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => {
                      addPlayer({ name: c.name, gender: c.gender, tier: c.tier })
                      setSearchQuery('')
                    }}
                    className="w-full min-h-11 flex items-center justify-between gap-2 px-3.5 py-2 text-left hover:bg-elevated/60 transition-colors focus-ring"
                  >
                    <span className="min-w-0 text-sm font-medium text-fg break-words">{c.name}</span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="text-2xs font-mono text-fg-dim">
                        {TIER_LABELS[c.tier]} · {c.gender}
                      </span>
                      <Icon name="plus" size={14} className="text-accent" />
                    </span>
                  </button>
                ))}
              </div>
            </Card>
          )}

          {searchQuery.trim() === '' && quickRegulars.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-xs font-medium text-fg-dim">{t('wizard.players.recentRegulars')}</span>
                <button
                  type="button"
                  disabled={copyingLast}
                  onClick={() => { void handleCopyLastSession() }}
                  className="text-2xs font-semibold text-accent hover:underline disabled-dim hit44"
                >
                  {copyingLast ? t('common.loading') : t('wizard.players.copyLast')}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {quickRegulars.map((c) => (
                  <Chip
                    key={c.name}
                    size="sm"
                    onClick={() => addPlayer({ name: c.name, gender: c.gender, tier: c.tier })}
                  >
                    {`+ ${c.name}`}
                  </Chip>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quick-add actions sit ABOVE the roster so hosts never scroll past 27+ players */}
      {showForm ? (
        <AddPlayerRow onAdd={handleAdd} onCancel={() => setShowForm(false)} canonicalPlayers={canonicalPlayers} />
      ) : (
        <div className="flex gap-2">
          <Button
            variant="dashed"
            className="flex-1"
            disabled={players.length >= required}
            onClick={() => setShowForm(true)}
          >
            {t('wizard.players.add')}</Button>
          <Button
            variant="dashed"
            disabled={players.length >= required}
            onClick={() => handleAdd('tbd', 'M', 2)}
            title={t('players.tbdHint')}
          >
            {t('legacy.players.addTbd')}</Button>
          <Button
            variant="dashed"
            className="inline-flex items-center gap-1.5 whitespace-nowrap"
            disabled={players.length >= required}
            onClick={() => setShowBulk((v) => !v)}
            title={t('players.bulkHint')}
          >
            <Icon name="list" size={14} />{t('legacy.players.bulk')}</Button>
        </div>
      )}

      {/* Bulk import panel */}
      {showBulk && (
        <BulkImport onClose={() => setShowBulk(false)} existingCount={players.length} max={required} canonicalPlayers={canonicalPlayers} />
      )}

      {/* Player list grouped by tier — one clean hairline Card per tier */}
      {players.length > 0 && (
        <div className="flex flex-col gap-4">
          {tierGroups.map(({ tier, players: group }) =>
            group.length === 0 ? null : (
              <section key={tier} className="flex flex-col gap-2">
                <div className="flex items-center gap-2 px-1">
                  <TierBadge tier={tier} />
                  <span className="text-xs font-medium text-fg-dim">{TIER_NAMES[tier]}</span>
                  <span className="text-2xs font-mono text-fg-dim ml-auto tabular-nums">{group.length}</span>
                </div>
                <Card variant="flush" radius="xl">
                  <div className="divide-y divide-border-subtle">
                    {group.map((player) => {
                      const isReg = canonicalPlayers.has(player.name.toLowerCase())
                      const amb = findAmbiguousMatches(player.name, isReg)
                      return (
                        <PlayerRow
                          key={player.id}
                          player={player}
                          onRemove={() => removePlayer(player.id)}
                          isRegistered={isReg}
                          ambiguousMatches={amb}
                        />
                      )
                    })}
                  </div>
                </Card>
              </section>
            )
          )}
        </div>
      )}

      {players.length === 0 && !showForm && !showBulk && (
        <Card radius="xl">
          <EmptyState
            title={t('wizard.players.empty', { required })}
            icon={<Icon name="history" size={40} />}
          />
        </Card>
      )}

      {/* Progress hint */}
      {players.length > 0 && !isComplete && (
        <p className="text-xs font-mono tabular-nums text-center text-fg-dim">
          {players.length < required
            ? `${required - players.length} more player${required - players.length > 1 ? 's' : ''} needed`
            : `${players.length - required} too many — remove ${players.length - required} to match session`}
        </p>
      )}

      <WizardCta>
        <Button
          className="w-full"
          disabled={!isComplete || !session.locked || hasAmbiguous}
          onClick={() => navigate('/session/constraints')}
        >
          {!session.locked
            ? t('wizard.players.locked')
            : hasAmbiguous
            ? t('wizard.players.ambiguous')
            : isComplete
            ? t('wizard.players.next')
            : t('wizard.players.needPlayers', { count: players.length, required })}
        </Button>
      </WizardCta>
    </div>
  )
}
