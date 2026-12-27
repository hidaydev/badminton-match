import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from '../router'
import { useGetTournament, usePublishTeamTournament, normalizeTeamMatches, getSaveErrorMessage } from '../queries'
import {
  computeTeamStandings,
  generateTeamDraw,
  teamMatchOutcome,
  teamMatchDirty,
  teamTarget,
  teamName,
  teamLogoPath,
  buildTeamMatchFiles,
  buildTeamsByDraw,
  TEAM_NAMES,
  PARTAI_CLASSES,
  type TeamMatch,
  type TeamInfo,
  type TeamTournamentSnapshot,
} from '../utils/teamTournament'
import TeamMatchCard from '../components/tournament/TeamMatchCard'
import TeamGroupSchedule from '../components/tournament/TeamGroupSchedule'
import ChampionCard from '../components/tournament/ChampionCard'
import Icon from '../../components/Icon'
import { useAdmin } from '../context/AdminContext'
import { Toast } from '../../components/Toast'
import { Tabs } from '../../components/Tabs'
import { ErrorText } from '../../components/ErrorText'
import { LoadingState } from '../../components/LoadingState'
import { Select } from '../../components/Field'
import { FileInput } from '../../components/Field'
import { StandingsTable } from '../../components/StandingsTable'
import { useImageUploadMap } from '../hooks/useImageUploadMap'
import { useAutoDismiss } from '../hooks/useAutoDismiss'
import { drawPositionPost, loadImage } from '../utils/canvasPost'
import { canvasToBlob, shareOrDownload } from '../utils/share'
import { loadOverlayImages } from '../utils/overlays'
import { t } from '../../i18n'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'

type Tab = 'klasemen' | 'jadwal' | 'final' | 'squads'

/** Index named team (0..5) dari nama kanonik; fallback ke index slot. */
const namedIdx = (name: string, fallback: number): number => {
  const k = (TEAM_NAMES as readonly string[]).indexOf(name)
  return k === -1 ? fallback : k
}

/** Halaman tournament format TIM: klasemen, undian, jadwal skor partai, final. */
export default function TeamTournamentPage() {
  const { id = '' } = useParams()
  // The server only accepts tournament writes from a host or admin, so a member
  // gets the same screen with the draw and score editors turned off.
  const { isAdmin } = useAdmin()
  const canEdit = isAdmin
  const { data, isFetching, isError, refetch } = useGetTournament(id)
  const snap = data && data.format === 'team' ? data : null

  const [tab, setTab] = useState<Tab>('klasemen')
  const [localMatches, setLocalMatches] = useState<TeamMatch[] | null>(null)
  const [prevSnap, setPrevSnap] = useState<TeamTournamentSnapshot | null>(null)
  const [publishError, setPublishError] = useState<string | null>(null)
  const [overlayError, setOverlayError] = useState<string | null>(null)
  // Undian hari-H: index = slot, value = index named team (0..5). null = belum diedit.
  const [slotToNamed, setSlotToNamed] = useState<number[] | null>(null)
  const { images: finalPhotos, fileInputRef: finalFileInputRef, openUpload: openFinalUpload, onFileChange: onFinalFileChange } = useImageUploadMap()
  const [finalPostMode, setFinalPostMode] = useState(false)
  const [overlays, setOverlays] = useState<Record<string, HTMLImageElement | undefined>>({})

  // Schedule-tab photo state — lifted here so photos survive tab switches
  const [schedulePartaiPhotos, setSchedulePartaiPhotos] = useState<Record<string, HTMLImageElement>>({})
  const [schedulePostModeMatches, setSchedulePostModeMatches] = useState<Record<string, boolean>>({})

  useEffect(() => {
    let active = true
    loadOverlayImages({
      logo: '/majadu-logo.png',
      badge: '/tournament-badge.png',
      chevrons: '/chevrons.png',
      sponsor: '/team-sponsor-logo.png',
      summaryBg: '/summary-bg.jpg',
      cardLogo: '/anniversary-card-logo.png',
    })
      .then((loaded) => {
        if (active) setOverlays(loaded)
      })
      .catch(() => {
        // Missing artwork must not stop the page; it only costs the post its
        // logo, so surface that instead of leaving an unhandled rejection.
        if (active) setOverlayError(t('tournament.error.overlays'))
      })
    return () => {
      active = false
    }
  }, [])

  const publish = usePublishTeamTournament(id)

  // Sync the editor with the server snapshot on refetch (the "adjust state
  // during render" pattern React recommends, not setState in an effect).
  if (snap && snap !== prevSnap) {
    setPrevSnap(snap)
    // When the save failed (a score validation, say) keep the user's local draft
    // so the typed scores are not lost or reset and can be corrected right away.
    if (!publish.isError || !localMatches) {
      setLocalMatches(normalizeTeamMatches(snap.matches))
    }
    setSlotToNamed(snap.teams.map((t, i) => namedIdx(t.name, i)))
  }

  /** Publish patch + surface error ke toast (rollback & OCC retry ditangani hook). */
  const publishPatch = (patch: { matches?: TeamMatch[]; teams?: TeamInfo[] }) => {
    publish.mutate(patch, {
      onSuccess: () => setPublishError(null),
      onError: (err) => setPublishError(getSaveErrorMessage(err)),
    })
  }

  useAutoDismiss(publishError, setPublishError, 5000)

  const teams = useMemo(() => snap?.teams ?? [], [snap?.teams])
  const matches = useMemo(() => localMatches ?? snap?.matches ?? [], [localMatches, snap?.matches])
  const standings = useMemo(() => computeTeamStandings(teams, matches), [teams, matches])
  const groupMatches = useMemo(() => matches.filter((m) => m.phase === 'group'), [matches])
  const finalMatch = useMemo(() => matches.find((m) => m.phase === 'final'), [matches])
  // dirty = match lokal beda dari snapshot server (skor atau court).
  const dirtyByMatchId = useMemo(() => {
    const serverById = new Map((snap?.matches ?? []).map((m) => [m.id, m]))
    const out: Record<string, boolean> = {}
    for (const m of matches) out[m.id] = teamMatchDirty(m, serverById.get(m.id))
    return out
  }, [matches, snap?.matches])

  if (isError) {
    return (
      <Card padding="md" radius="xl" className="flex items-center justify-between gap-3 border-error/30 bg-error/10">
        <ErrorText>{t('tournaments.loadFailed')}</ErrorText>
        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
          {t('legacy.retry')}
        </Button>
      </Card>
    )
  }

  if (!snap) {
    if (isFetching) {
      return <LoadingState label={t('app.loading')} rows={4} />
    }
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-16 text-center">
        <p className="text-sm text-fg-dim">{t('tournaments.error.notFound')}</p>
        <Link to="/tournaments" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
          {t('tournaments.backToList')}
        </Link>
      </div>
    )
  }
  const groupComplete = groupMatches.length === 9 && groupMatches.every((m) => teamMatchOutcome(m).complete)
  const hasFinal = !!finalMatch

  // Final match result
  const finalOutcome = finalMatch ? teamMatchOutcome(finalMatch) : null
  const championId =
    finalMatch !== undefined && finalOutcome?.complete
      ? finalOutcome.aWins > finalOutcome.bWins
        ? finalMatch.teamA
        : finalMatch.teamB
      : null
  const runnerUpId =
    finalMatch !== undefined && finalOutcome?.complete
      ? finalOutcome.aWins > finalOutcome.bWins ? finalMatch.teamB : finalMatch.teamA
      : null
  const championName = championId ? teamName(teams, championId) : null
  const runnerUpName = runnerUpId ? teamName(teams, runnerUpId) : null

  const saveMatches = (matches: TeamMatch[]) => {
    setLocalMatches(matches)
    publishPatch({ matches })
  }

  // Manual match-day draw: which slot every named team gets. Picking a slot that
  // is already taken swaps the two (a bijection between 6 named teams and 6
  // slots).
  const assignDrawSlot = (namedK: number, slotIdx: number) => {
    setSlotToNamed((prev) => {
      if (!prev) return prev
      const cur = prev.indexOf(namedK)
      if (cur === -1 || cur === slotIdx) return prev
      const next = [...prev]
      next[cur] = next[slotIdx]
      next[slotIdx] = namedK
      return next
    })
  }

  const handleUndian = () => {
    const ids = teams.map((t) => t.id)
    const draw = generateTeamDraw(ids)
    const matches: TeamMatch[] = draw.map(([a, b, court], i) => ({
      id: `g-${i + 1}`,
      phase: 'group',
      teamA: a,
      teamB: b,
      partai: [{ scoreA: null, scoreB: null }, { scoreA: null, scoreB: null }, { scoreA: null, scoreB: null }],
      courts: [court, court, court],
    }))
    // Move the team ENTRIES (slot id, name, roster) according to the draw, not
    // just the labels, so the roster follows the name wherever the team is
    // placed.
    const perm = slotToNamed ?? teams.map((_, i) => i)
    const namedTeams = buildTeamsByDraw(teams, perm)
    setLocalMatches(matches)
    publishPatch({ matches, teams: namedTeams })
    setTab('jadwal')
  }

  const handleBuatFinal = () => {
    if (!groupComplete || hasFinal) return
    const [first, second] = standings
    if (!first || !second) return
    const final: TeamMatch = {
      id: 'final',
      phase: 'final',
      teamA: first.teamId,
      teamB: second.teamId,
      partai: [{ scoreA: null, scoreB: null }, { scoreA: null, scoreB: null }, { scoreA: null, scoreB: null }],
      courts: ['Court 12', 'Court 12', 'Court 12'],
    }
    saveMatches([...(localMatches ?? snap.matches), final])
    setTab('final')
  }

  const handleFinalDownload = async () => {
    if (!finalMatch) return

    const { files } = await buildTeamMatchFiles({
      teams,
      match: finalMatch,
      partaiPhotos: finalPhotos,
      photoKey: (pi) => `partai-${pi}`,
      overlays,
      matchSubtitle: 'FINAL',
      summarySubtitle: 'FINAL',
      filePrefix: 'final',
    })

    const champPhoto = finalPhotos['champion']
    if (champPhoto && championName) {
      const champLogoPath = teamLogoPath(championName)
      const champLogoImg = champLogoPath
        ? await loadImage(champLogoPath).catch(() => undefined)
        : undefined
      const c = document.createElement('canvas')
      drawPositionPost({ canvas: c, photo: champPhoto, positionLabel: '🏆 CHAMPION', name: championName, logo: overlays.logo, chevrons: overlays.chevrons, sponsor: overlays.sponsor, badge: overlays.badge, cardLogo: overlays.cardLogo, teamLogo: champLogoImg })
      const blob = await canvasToBlob(c)
      if (blob) files.push(new File([blob], 'champion.jpg', { type: 'image/jpeg' }))
    }

    const runnerUpPhoto = finalPhotos['runnerup']
    if (runnerUpPhoto && runnerUpName) {
      const runnerUpLogoPath = teamLogoPath(runnerUpName)
      const runnerUpLogoImg = runnerUpLogoPath
        ? await loadImage(runnerUpLogoPath).catch(() => undefined)
        : undefined
      const c = document.createElement('canvas')
      drawPositionPost({ canvas: c, photo: runnerUpPhoto, positionLabel: '🥈 RUNNER-UP', name: runnerUpName, logo: overlays.logo, chevrons: overlays.chevrons, sponsor: overlays.sponsor, badge: overlays.badge, cardLogo: overlays.cardLogo, teamLogo: runnerUpLogoImg })
      const blob = await canvasToBlob(c)
      if (blob) files.push(new File([blob], 'runner-up.jpg', { type: 'image/jpeg' }))
    }

    if (files.length > 0) await shareOrDownload(files, championName ? `Final · ${championName}` : 'Final')
  }

  const updatePartai = (matchIdx: number, partaiIdx: number, patch: Partial<{ scoreA: number | null; scoreB: number | null }>) => {
    if (!localMatches) return
    const matches = localMatches.map((m, i) =>
      i === matchIdx
        ? { ...m, partai: m.partai.map((p, j) => (j === partaiIdx ? { ...p, ...patch } : p)) }
        : m
    )
    setLocalMatches(matches)
  }

  const updateCourt = (matchIdx: number, name: string) => {
    if (!localMatches) return
    // Satu court per team-match → semua partai memakai court yang sama.
    setLocalMatches(localMatches.map((m, i) =>
      i === matchIdx ? { ...m, courts: [name, name, name] as [string, string, string] } : m))
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'klasemen', label: t('legacy.standings') },
    { id: 'jadwal', label: t('summary.tab.schedule') },
    { id: 'final', label: t('bracket.final') },
    { id: 'squads', label: t('team.tab.squads') },
  ]

  const toastMessage = publishError ?? overlayError
  const dismissToast = () => {
    if (publishError) setPublishError(null)
    else setOverlayError(null)
  }

  return (
    <div className="flex flex-col gap-0 -mx-4 -mt-4">
      {toastMessage && <Toast message={toastMessage} onDismiss={dismissToast} />}
      <div className="bg-surface px-4 pt-3 pb-0 border-b border-border-subtle">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-lg font-bold tracking-tight text-fg sm:text-xl leading-tight min-w-0 truncate">{snap.name}</h1>
          {publish.isPending && <span className="text-xs text-fg-dim shrink-0">{t('teamTournament.saving')}</span>}
        </div>
        <p className="text-xs font-mono tabular-nums text-fg-dim mt-0.5 mb-3">
          {t('legacy.teamTournament.meta', { date: snap.date, groupTarget: teamTarget('group'), finalTarget: teamTarget('final') })}</p>
        <Tabs
          items={tabs}
          value={tab}
          onChange={(next) => setTab(next as Tab)}
          label={t('tournament.tabs')}
          panelId="team-tournament-tabs-panel"
          idPrefix="team-tournament-tabs-tab"
          variant="underline"
          className="flex"
          tabClassName={() => 'flex-1 justify-center py-2.5'}
        />
      </div>

      <div
        id="team-tournament-tabs-panel"
        role="tabpanel"
        aria-labelledby={`team-tournament-tabs-tab-${tab}`}
        className="px-4 pt-4 flex flex-col gap-4"
      >
        {tab === 'klasemen' && (
          <>
            <Card variant="flush" radius="xl">
              <div className="px-4 py-2.5 border-b border-border-subtle text-xs font-medium text-fg-dim">
                {t('legacy.standings')}
              </div>
              <StandingsTable
                layout="team"
                labels={{ pointsSuffix: 'pt' }}
                rows={standings.map((r, i) => {
                  const team = teams.find((t) => t.id === r.teamId)
                  const members =
                    team === undefined || team.players.length === 0 ? undefined : (
                      <>
                        {team.players.map((p) => (
                          <span key={p.name} className="text-2xs text-fg-dim">
                            <span className="font-mono font-semibold text-fg-dim">{p.cls}</span> {p.name}
                          </span>
                        ))}
                      </>
                    )
                  return {
                    key: r.teamId,
                    rank: i + 1,
                    // Nama tim fixed & terkunci (dipilih saat registrasi) — tidak bisa diedit di sini.
                    name: r.teamName,
                    points: r.points,
                    wins: r.teamWins,
                    losses: r.teamLosses,
                    pointsFor: r.pointsFor,
                    pointsAgainst: r.pointsAgainst,
                    highlighted: i < 2 && groupComplete,
                    details: members,
                  }
                })}
              />
            </Card>
            {groupMatches.length === 0 && (
              <Card variant="flush" radius="xl">
                <div className="px-4 py-2 border-b border-border-subtle text-xs font-medium text-fg-dim">
                  {t('legacy.teamTournament.teamDraw')}</div>
                {TEAM_NAMES.map((name, k) => {
                  const slot = (slotToNamed ?? teams.map((_, i) => i)).indexOf(k)
                  return (
                    <div key={name} className="flex items-center gap-3 px-4 py-2 border-b border-border-subtle last:border-0">
                      <span className="flex-1 text-sm text-fg truncate">{name}</span>
                      {canEdit ? (
                        <Select
                          value={String(slot)}
                          onChange={(e) => assignDrawSlot(k, Number(e.target.value))}
                          className="w-28 px-2"
                          aria-label={`Slot for ${name}`}
                        >
                          {TEAM_NAMES.map((_, si) => (
                            <option key={si} value={si}>{t('legacy.teamTournament.team', { team: si + 1 })}</option>
                          ))}
                        </Select>
                      ) : (
                        <span className="text-sm text-fg-dim">{t('legacy.teamTournament.team', { team: slot + 1 })}</span>
                      )}
                    </div>
                  )
                })}
                {canEdit && (
                  <div className="p-3">
                    <Button className="w-full" onClick={handleUndian} disabled={publish.isPending}>
                      {t('legacy.groupDrawTitle')}</Button>
                  </div>
                )}
              </Card>
            )}
            {canEdit && groupComplete && !hasFinal && (
              <Button className="w-full" onClick={handleBuatFinal} disabled={publish.isPending}>
                {t('legacy.teamTournament.createFinal')}</Button>
            )}
            {!groupComplete && groupMatches.length > 0 && (
              <p className="text-xs text-fg-dim text-center">{t('legacy.teamTournament.finalHint')}</p>
            )}
          </>
        )}

        {tab === 'jadwal' && (
          <TeamGroupSchedule
            teams={teams}
            matches={matches}
            canEdit={canEdit}
            saving={publish.isPending}
            overlays={overlays}
            partaiPhotos={schedulePartaiPhotos}
            postModeMatches={schedulePostModeMatches}
            onChangePartai={(matchIdx, pi, patch) => updatePartai(matchIdx, pi, patch)}
            onUpdateCourt={updateCourt}
            dirtyByMatchId={dirtyByMatchId}
            onSave={() => localMatches && saveMatches(localMatches)}
            onDraw={handleUndian}
            onSetPartaiPhoto={(key, img) => setSchedulePartaiPhotos((prev) => ({ ...prev, [key]: img }))}
            onSetPostMode={(matchId, on) => setSchedulePostModeMatches((prev) => ({ ...prev, [matchId]: on }))}
          />
        )}

        {tab === 'final' && (
          <>
            {finalMatch ? (
              <>
                {/* FigCraft 06.5: Minimalist Champion Card — zero gradient/emoji */}
                {finalOutcome?.complete && championName && (
                  <ChampionCard
                    label={t('team.champion')}
                    name={championName}
                    subtitle={`${finalOutcome.aWins} – ${finalOutcome.bWins}`}
                  />
                )}
                <TeamMatchCard
                  key={finalMatch.id}
                  match={finalMatch}
                  teams={teams}
                  canEdit={canEdit}
                  saving={publish.isPending}
                  dirty={dirtyByMatchId[finalMatch.id] ?? false}
                  onChange={(_, pi, patch) => updatePartai((localMatches ?? snap.matches).findIndex((x) => x.id === finalMatch.id), pi, patch)}
                  onUpdateCourt={updateCourt}
                  matchIdx={(localMatches ?? snap.matches).findIndex((x) => x.id === finalMatch.id)}
                  onSave={() => localMatches && saveMatches(localMatches)}
                  postProps={{
                    isPostMode: finalPostMode,
                    onTogglePostMode: () => setFinalPostMode((v) => !v),
                    partaiPhotos: PARTAI_CLASSES.map((_, pi) => finalPhotos[`partai-${pi}`]),
                    onUploadPartai: (pi) => openFinalUpload(`partai-${pi}`),
                    onDownload: handleFinalDownload,
                    uploadedCount: Object.keys(finalPhotos).length,
                  }}
                />

                {/* Export Posts — champion + runner-up photos + download */}
                {finalPostMode && (
                <Card padding="sm" radius="xl" className="flex flex-col gap-2">
                  <h3 className="text-xs font-medium text-fg-dim">{t('legacy.teamTournament.positionPhotos')}</h3>

                  {championName && (
                    <div className="flex min-h-11 items-center justify-between">
                      <span className="text-xs text-fg-dim">{t('legacy.teamTournament.championPhoto')}</span>
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => openFinalUpload('champion')}
                          className="w-9 h-9 rounded-full bg-elevated border border-border-subtle flex items-center justify-center text-fg-dim hover:text-fg transition-colors focus-ring hit44"
                          aria-label={t('tournament.uploadChampion')}
                        >
                          <Icon name="camera" size={13} strokeWidth={2.2} />
                        </button>
                        {finalPhotos['champion'] && <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-success border border-surface" />}
                      </div>
                    </div>
                  )}

                  {runnerUpName && (
                    <div className="flex min-h-11 items-center justify-between">
                      <span className="text-xs text-fg-dim">{t('legacy.teamTournament.runnerUpPhoto')}</span>
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => openFinalUpload('runnerup')}
                          className="w-9 h-9 rounded-full bg-elevated border border-border-subtle flex items-center justify-center text-fg-dim hover:text-fg transition-colors focus-ring hit44"
                          aria-label={t('tournament.uploadRunnerUp')}
                        >
                          <Icon name="camera" size={13} strokeWidth={2.2} />
                        </button>
                        {finalPhotos['runnerup'] && <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-success border border-surface" />}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1 border-t border-border-subtle mt-1">
                    <span className="text-xs font-mono tabular-nums text-fg-dim">{t('legacy.teamTournament.photoCount', { done: Object.keys(finalPhotos).filter(k => k === 'champion' || k === 'runnerup').length, total: (championName ? 1 : 0) + (runnerUpName ? 1 : 0) })}</span>
                  </div>
                </Card>
                )}

                <FileInput
                  accept="image/jpeg,image/png,image/webp"
                  ref={finalFileInputRef}
                  onChange={onFinalFileChange}
                />
              </>
            ) : (
              <p className="text-fg-dim text-xs text-center py-8">
                {groupComplete ? 'Click "Create Final" in the Standings tab.' : 'Finish the group phase first.'}
              </p>
            )}
          </>
        )}
        {tab === 'squads' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {teams.map((team, idx) => (
              <Card key={team.id} variant="flush" radius="xl">
                <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border-subtle bg-elevated/40">
                  <span className="text-sm font-semibold text-fg truncate">{team.name}</span>
                  <span className="text-2xs font-mono text-fg-dim tabular-nums">#{idx + 1}</span>
                </div>
                <ul role="list" className="divide-y divide-border-subtle">
                  {team.players.map((p) => (
                    <li key={`${team.id}-${p.cls}-${p.name}`} className="flex items-center justify-between gap-3 px-4 py-2">
                      <span className="text-sm text-fg truncate">{p.name}</span>
                      <span className="px-1.5 py-0.5 rounded-lg bg-elevated border border-border-subtle text-2xs font-mono font-semibold text-fg-dim shrink-0">
                        {p.cls}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
