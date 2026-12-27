import { useState, useEffect } from 'react'
import { useParams, useNavigate, useLegacySlug } from '../router'
import { useQueryClient } from '@tanstack/react-query'
import {
  useGetSession,
  useSessionRealtime,
  useSetSessionLock,
  useTogglePlayed,
  useSetScore,
  useSwapPlayers,
  useSetAbsent,
  useSetGameSkipped,
  useReplacePlayer,
  useSwapSlots,
  useSwapTeams,
  useChangePlayer,
  type CloudSnapshot,
} from '../queries'
import { registerPlayer } from '../queries/endpoints'
import { selectSlotsPerCourt } from '../store/selectors'
import { collectAmbiguousBaseNames } from '../utils/nameParser'
import { AmbiguousNamesProvider, combineAmbiguous, useAmbiguousNames } from '../context/AmbiguousNamesContext'
import type { GeneratorResult } from '../generator'
import type { SlotSwapTarget } from '../utils/slotSwap'
import type { TeamSwapTarget, SwapTarget } from '../utils/swap'
import SummaryModal from '../components/SummaryModal'
import { Toast } from '../../components/Toast'
import { useAdmin } from '../context/AdminContext'
import { useLastSession } from '../hooks/useLastSession'
import { mutationToastHandlers } from '../hooks/useAutoDismiss'
import { getSaveErrorMessage } from '../queries/errors'
import { communityQueryKey } from '../queries/keys'
import { communityHref } from '../../routes.manifest'
import { t } from '../../i18n'
import { PAGE_COLUMN } from '../../components/Page'
import { SkipLink } from '../../components/SkipLink'
import { TopBar } from '../../components/TopBar'
import { usePageTitle } from '../../hooks/usePageTitle'
import { Button, ButtonLink } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { LoadingState } from '../../components/LoadingState'

export default function SharedSessionPage() {
  const { sessionId = '' } = useParams<{ sessionId: string }>()
  usePageTitle('shared.title')
  const slug = useLegacySlug()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [saveError, setSaveError] = useState<string | null>(null)
  const [registering, setRegistering] = useState(false)
  // Hook wajib sebelum early return di bawah.
  const globalAmbiguous = useAmbiguousNames()
  // The server only accepts session writes from a host or admin, so a member
  // gets the same screen without any edit affordance.
  const { isAdmin } = useAdmin()
  const canEdit = isAdmin

  const { mutate: togglePlayed, isPending: togglePlayedPending } = useTogglePlayed(sessionId)
  const { mutateAsync: setScore, isPending: setScorePending } = useSetScore(sessionId)
  const { mutate: swapPlayers, isPending: swapPlayersPending } = useSwapPlayers(sessionId)
  const { mutate: setAbsent, isPending: setAbsentPending } = useSetAbsent(sessionId)
  const { mutateAsync: setSkippedAsync, isPending: setSkippedPending } = useSetGameSkipped(sessionId)
  const { mutate: replacePlayer, isPending: replacePlayerPending } = useReplacePlayer(sessionId)
  const { mutate: swapSlots, isPending: swapSlotsPending } = useSwapSlots(sessionId)
  const { mutate: swapTeams, isPending: swapTeamsPending } = useSwapTeams(sessionId)
  const { mutate: changePlayer, isPending: changePlayerPending } = useChangePlayer(sessionId)
  const { mutateAsync: setSessionLocked, isPending: lockPending } = useSetSessionLock(sessionId)

  const isSaving =
    registering ||
    togglePlayedPending ||
    setScorePending ||
    swapPlayersPending ||
    setAbsentPending ||
    setSkippedPending ||
    replacePlayerPending ||
    swapSlotsPending ||
    swapTeamsPending ||
    changePlayerPending

  const { connected: realtimeConnected, reconnecting: realtimeReconnecting } = useSessionRealtime(sessionId)

  const { data: snapshot, isLoading, isError, refetch, isFetching } = useGetSession(sessionId, {
    refetchInterval: realtimeConnected ? false : isSaving ? false : 5_000,
    refetchOnWindowFocus: true,
  })

  const { save } = useLastSession()

  useEffect(() => {
    if (!snapshot || !sessionId) return
    save({
      id: sessionId,
      slug,
      title: snapshot.session.title,
      date: snapshot.session.date,
      playerCount: snapshot.players.length,
      totalGames: snapshot.schedule.length,
      locked: !!snapshot.session.locked,
    })
  }, [save, sessionId, slug, snapshot])

  const header = (
    <TopBar
      title={snapshot?.session.title || t('shared.title')}
      onBack={() => (window.history.length <= 1 ? navigate('/sessions') : navigate(-1))}
      right={
        realtimeReconnecting ? (
          <span role="status" className="text-xs text-warning">
            {t('legacy.sharedSession.reconnecting')}
          </span>
        ) : undefined
      }
    >
      {!snapshot?.session.title && (
        <h1 className="sr-only">{t('sessions.title')}</h1>
      )}
    </TopBar>
  )

  if (isLoading) {
    return (
      <div className="min-h-screen bg-ground text-fg flex flex-col">
        <SkipLink />
        {header}
        <main id="main" className={`flex-1 ${PAGE_COLUMN} pt-6 pb-[calc(3rem+env(safe-area-inset-bottom))]`}>
          <LoadingState label={t('legacy.common.loadingSession')} rows={4} />
        </main>
      </div>
    )
  }

  // A failed read and a missing session are different screens: reporting a
  // dropped connection as "not found" tells the host their session is gone and
  // offers only a way out. Only a 404 says not found; everything else keeps the
  // screen and offers a retry.
  if (isError) {
    return (
      <div className="min-h-screen bg-ground text-fg flex flex-col">
        <SkipLink />
        {header}
        <main id="main" className={`flex-1 flex items-center justify-center ${PAGE_COLUMN} pt-6 pb-[calc(3rem+env(safe-area-inset-bottom))]`}>
          <div role="alert" className="w-full">
            <EmptyState
              title={t('session.error.load')}
              action={
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <Button variant="secondary" size="sm" className="font-semibold" onClick={() => void refetch()}>
                    {t('session.action.retry')}
                  </Button>
                  <ButtonLink variant="ghost" size="sm" to={communityHref(slug, '/')}>
                    {t('session.backToCommunity')}
                  </ButtonLink>
                </div>
              }
            />
          </div>
        </main>
      </div>
    )
  }

  if (!snapshot) {
    return (
      <div className="min-h-screen bg-ground text-fg flex flex-col">
        <SkipLink />
        {header}
        <main id="main" className={`flex-1 flex items-center justify-center ${PAGE_COLUMN} pt-6 pb-[calc(3rem+env(safe-area-inset-bottom))]`}>
          <EmptyState
            title={t('session.error.notFound')}
            action={
              <ButtonLink variant="ghost" size="sm" to={communityHref(slug, '/')}>
                {t('session.backToCommunity')}
              </ButtonLink>
            }
          />
        </main>
      </div>
    )
  }

  const playerMap = snapshot ? new Map(snapshot.players.map((p) => [p.id, p])) : new Map()
  // Union with the global set: a name that is ambiguous in the population keeps
  // its badge even when it appears once in this session.
  const ambiguousNames = combineAmbiguous(
    globalAmbiguous,
    collectAmbiguousBaseNames((snapshot?.players ?? []).map((p) => p.name)),
  )

  const result: GeneratorResult = {
    schedule: snapshot.schedule,
    playCount: {},
    sitCount: {},
    partnerWith: {},
    facedBy: {},
    unplacedFixMatches: [],
  }

  return (
    <AmbiguousNamesProvider value={ambiguousNames}>
      <div className="min-h-screen bg-ground text-fg flex flex-col">
        <SkipLink />
        {header}
        <main id="main" className="flex-1 flex flex-col">
          {saveError && <Toast message={saveError} onDismiss={() => setSaveError(null)} />}
      <SummaryModal
        result={result}
        playerMap={playerMap}
        slotsPerCourt={selectSlotsPerCourt(snapshot.session)}
        courtNames={snapshot.session.courtNames ?? []}
        playedGames={snapshot.playedGames}
        gameScores={snapshot.gameScores}
        scoring={snapshot.session.scoring}
        onTogglePlayedGame={(key) => {
          const current = queryClient.getQueryData<CloudSnapshot>(communityQueryKey('session', sessionId))
          const willBePlayed = !current?.playedGames.includes(key)
          togglePlayed({ key, nextPlayed: willBePlayed }, mutationToastHandlers(setSaveError))
        }}
        onSetGameScore={async (key, sets) => { await setScore({ key, sets }) }}
        title={snapshot.session.title ?? ''}
        date={snapshot.session.date ?? ''}
        sessionStart={snapshot.session.sessionStart}
        slotMinutes={snapshot.session.slotMinutes}
        courtTimes={snapshot.session.courtTimes}
        saving={isSaving}
        onSwapPlayers={(t1, t2) => swapPlayers({ t1, t2 }, mutationToastHandlers(setSaveError))}
        absentPlayers={snapshot.absentPlayers ?? []}
        skippedPlayers={snapshot.skippedPlayers ?? {}}
        onSetAbsent={(nextAbsent) => setAbsent({ nextAbsent }, mutationToastHandlers(setSaveError))}
        onSetGameSkipped={async (key, playerIds) => {
          // Resolves per game so the confirm handler can stop on the first failure.
          await setSkippedAsync({ key, playerIds }, mutationToastHandlers(setSaveError))
        }}
        onReplacePlayer={async (playerId, newName) => {
          setRegistering(true)
          try {
            await registerPlayer(newName)
          } catch (err) {
            setSaveError(getSaveErrorMessage(err))
            return
          } finally {
            setRegistering(false)
          }
          replacePlayer({ playerId, newName }, mutationToastHandlers(setSaveError))
        }}
        onSwapSlots={(g1: SlotSwapTarget, g2: SlotSwapTarget) => swapSlots({ g1, g2 }, mutationToastHandlers(setSaveError))}
        onSwapTeams={(t1: TeamSwapTarget, t2: TeamSwapTarget) => swapTeams({ t1, t2 }, mutationToastHandlers(setSaveError))}
        onChangePlayer={async (target: SwapTarget, newName: string) => {
          setRegistering(true)
          try {
            // Check if typed name matches an existing player in the snapshot
            const existingPlayer = snapshot?.players.find(
              p => p.name.trim().toLowerCase() === newName.trim().toLowerCase()
            )
            const playerId = existingPlayer
              ? existingPlayer.id  // Use existing UUID — don't call registerPlayer
              : (await registerPlayer(newName)).playerId
            changePlayer({ target, newName: playerId, playerName: newName }, mutationToastHandlers(setSaveError))
          } catch (err) {
            setSaveError(getSaveErrorMessage(err))
          } finally {
            setRegistering(false)
          }
        }}
        standalone
        shareSessionId={canEdit ? sessionId : undefined}
        onRefetch={() => refetch()}
        isRefetching={isFetching}
        locked={!!snapshot?.session?.locked}
        readOnly={!canEdit || !!snapshot?.session?.locked}
        onSetLocked={canEdit ? async (nextLocked) => {
          const version = snapshot.version
          if (version == null) {
            setSaveError('Session version is not loaded. Reload and try again.')
            return
          }
          try {
            await setSessionLocked({ locked: nextLocked, version })
          } catch (err) {
            setSaveError(getSaveErrorMessage(err))
          }
        } : undefined}
        lockBusy={lockPending}
      />
        </main>
      </div>
    </AmbiguousNamesProvider>
  )
}
