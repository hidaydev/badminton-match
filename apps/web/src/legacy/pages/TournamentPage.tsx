import { useState } from 'react'
import { useLegacySlug, useParams, Navigate, Link } from '../router'
import { communityTimeZone, useCommunityConfig } from '../../community/useCommunityConfig'
import { useQueryClient } from '@tanstack/react-query'
import {
  useGetTournament,
  useConfirmGroups,
  useSetTournamentScore,
} from '../queries'
import { communityQueryKey } from '../queries/keys'
import { GROUP_IDS, EMPTY_GROUPS, type GroupId } from '../utils/tournament'
import { todayLocal } from '../utils/time'
import { formatLongDate } from '../../utils/day'
import { t } from '../../i18n'
import { Tabs } from '../../components/Tabs'
import { useAutoDismiss, mutationToastHandlers } from '../hooks/useAutoDismiss'
import { useAdmin } from '../context/AdminContext'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { ErrorText } from '../../components/ErrorText'
import { Toast } from '../../components/Toast'
import GroupAssignment from '../components/tournament/GroupAssignment'
import GroupMatches from '../components/tournament/GroupMatches'
import BracketTab from '../components/tournament/BracketTab'
import StandingsTab from '../components/tournament/StandingsTab'
import { Spinner } from '../../components/Spinner'
import Icon from '../../components/Icon'

type Tab = 'groups' | 'bracket' | 'standings'

function GroupLoadingSkeleton() {
  return (
    <div role="status" className="space-y-4 animate-pulse">
      <span className="sr-only">{t('common.loading')}</span>
      <div className="flex justify-end">
        <div className="h-4 w-20 bg-elevated rounded" />
      </div>
      {GROUP_IDS.map((g) => (
        <div key={g} className="bg-surface border border-border-subtle rounded-xl overflow-hidden">
          <div className="px-4 py-2 flex justify-between items-center border-b border-border-subtle">
            <div className="h-4 w-16 bg-elevated rounded" />
            <div className="h-3 w-12 bg-elevated rounded" />
          </div>
          <div className="divide-y divide-border-subtle">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center px-4 py-3 gap-2">
                <div className="flex-1 h-4 bg-elevated rounded" />
                <div className="h-6 w-14 bg-elevated rounded-lg shrink-0" />
                <div className="flex-1 h-4 bg-elevated rounded" />
              </div>
            ))}
          </div>
          <div className="border-t border-border-subtle px-4 py-2 space-y-1">
            <div className="h-3 w-full bg-elevated/40 rounded mb-1" />
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-6 bg-elevated/60 rounded" />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

export default function TournamentPage() {
  const { id = '' } = useParams()
  // The server only accepts tournament writes from a host or admin, so a member
  // gets the same screen with the score and group editors turned off.
  const { isAdmin } = useAdmin()
  const canEdit = isAdmin
  const slug = useLegacySlug()
  const { config } = useCommunityConfig(slug)
  const [tab, setTab] = useState<Tab>('groups')
  const [localGroups, setLocalGroups] = useState<Record<GroupId, (string | null)[]>>(
    () => ({ A: [null, null, null, null], B: [null, null, null, null], C: [null, null, null, null], D: [null, null, null, null] })
  )
  const [saveError, setSaveError] = useState<string | null>(null)

  // Auto-dismiss error toast after 5 seconds
  useAutoDismiss(saveError, setSaveError, 5000)

  const queryClient = useQueryClient()
  const { data: snapshot, isFetching, isError, refetch } = useGetTournament(id)

  // This page is for the classic format only: narrowed from the snapshot union.
  const classic = snapshot && snapshot.format !== 'team' ? snapshot : null

  const handleOpenModal = async () => {
    await queryClient.invalidateQueries({ queryKey: communityQueryKey('tournament', id) })
  }

  const pairs = classic?.pairs ?? []
  const committedGroups = classic?.groups ?? EMPTY_GROUPS
  const matches = classic?.matches ?? []
  const name = classic?.name ?? ''
  const groupCount = GROUP_IDS.filter((g) => committedGroups[g].length > 0).length

  // Sync localGroups ONLY when committedGroups actually changes on the server.
  // The "prevCommitted" pattern stops localGroups from being reverted on every render while
  // the user is editing (old bug: if committedGroups !== localGroups → setLocalGroups on every render).
  const [prevCommitted, setPrevCommitted] = useState<Record<GroupId, string[]> | null>(null)
  if (committedGroups !== prevCommitted) {
    setPrevCommitted(committedGroups)
    // Normalise: the server sends string[], the UI needs (string | null)[] with
    // 4 slots per group.
    const toSlots = (arr: string[] | undefined): (string | null)[] => {
      const result: (string | null)[] = (arr ?? []).slice(0, 4)
      while (result.length < 4) result.push(null)
      return result
    }
    setLocalGroups({
      A: toSlots(committedGroups.A),
      B: toSlots(committedGroups.B),
      C: toSlots(committedGroups.C),
      D: toSlots(committedGroups.D),
    })
  }
  const date = classic?.date ?? todayLocal(communityTimeZone(config))

  const groupsFull = GROUP_IDS.every((g) => committedGroups[g].length === 4)

  const addPairToGroup = (pairId: string, groupId: GroupId, slotIndex: number) =>
    setLocalGroups((prev) => {
      const arr = [...prev[groupId]]
      arr[slotIndex] = pairId
      return { ...prev, [groupId]: arr }
    })

  const removePairFromGroup = (pairId: string) =>
    setLocalGroups((prev) => ({
      A: prev.A.map((id) => (id === pairId ? null : id)),
      B: prev.B.map((id) => (id === pairId ? null : id)),
      C: prev.C.map((id) => (id === pairId ? null : id)),
      D: prev.D.map((id) => (id === pairId ? null : id)),
    }))

  const { mutate: confirmGroups, isPending: confirmPending } = useConfirmGroups(id)
  const { mutate: setTournamentScore, isPending: setScorePending } = useSetTournamentScore(id)

  const isSaving = confirmPending || setScorePending

  // No id in the URL (e.g. direct access to /tournament): go back to the list.
  if (!id) return <Navigate to="/tournaments" replace />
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
  // A 404 comes back as `null`, not an empty snapshot: show that instead of a
  // fabricated bracket with today's date.
  if (snapshot === null) {
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-16 text-center">
        <p className="text-sm text-fg-dim">{t('tournaments.error.notFound')}</p>
        <Link to="/tournaments" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
          {t('tournaments.backToList')}
        </Link>
      </div>
    )
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'groups', label: t('tournament.tab.groups') },
    { id: 'bracket', label: t('tournament.tab.bracket') },
    { id: 'standings', label: t('tournament.tab.standings') },
  ]

  const handleTabChange = (newTab: Tab) => setTab(newTab)

  return (
    <div className="flex flex-col gap-0 -mx-4 -mt-4">
      {saveError && <Toast message={saveError} onDismiss={() => setSaveError(null)} />}
      {/* Header */}
      <div className="bg-surface px-4 pt-3 pb-0 border-b border-border-subtle">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-lg font-bold tracking-tight text-fg sm:text-xl leading-tight min-w-0 truncate">{name}</h1>
          {groupsFull && (
            isSaving ? (
              <Spinner size={14} className="text-fg-dim shrink-0" label={t('app.loading')} />
            ) : (
              <Icon name="check" size={14} className="text-fg-dim shrink-0" />
            )
          )}
        </div>
        {snapshot && (
          <p className="text-xs font-mono tabular-nums text-fg-dim mt-0.5 mb-3 break-words">
            {formatLongDate(date, false)} · {t(pairs.length === 1 ? 'classic.header.pair' : 'classic.header.pairs', { count: pairs.length })} · {t(groupCount === 1 ? 'classic.header.group' : 'classic.header.groups', { count: groupCount })}
          </p>
        )}
        <Tabs
          items={tabs}
          value={tab}
          onChange={(id) => handleTabChange(id as Tab)}
          label={t('tournament.tabs')}
          panelId="tournament-tabs-panel"
          idPrefix="tournament-tabs-tab"
          variant="underline"
          className="flex"
          tabClassName={() => 'flex-1 py-2.5'}
        />
      </div>

      {/* Tab content */}
      <div
        id="tournament-tabs-panel"
        role="tabpanel"
        aria-labelledby={`tournament-tabs-tab-${tab}`}
        className="px-4 pt-4"
      >
        {tab === 'groups' && (
          isFetching && snapshot === undefined
            ? <GroupLoadingSkeleton />
            : groupsFull
              ? <GroupMatches
                  pairs={pairs}
                  groups={committedGroups}
                  matches={matches}
                  canEdit={canEdit}
                  onSetMatchScore={(id, a, b) => setTournamentScore({ matchId: id, scoreA: a, scoreB: b }, mutationToastHandlers(setSaveError))}
                  onOpenModal={handleOpenModal}
                  isFetching={isFetching}
                  refetch={refetch}
                />
              : canEdit
                ? <GroupAssignment
                    pairs={pairs}
                    groups={localGroups}
                    onAddPairToGroup={addPairToGroup}
                    onRemovePairFromGroup={removePairFromGroup}
                    onConfirmGroups={() => confirmGroups({ localGroups: (Object.fromEntries(GROUP_IDS.map(g => [g, localGroups[g].filter((id): id is string => id !== null)])) as Record<GroupId, string[]>), name, date, pairs }, mutationToastHandlers(setSaveError))}
                    isLoading={confirmPending || isFetching}
                  />
                : (
                  <p className="text-fg-dim text-sm text-center py-16">
                    {t('legacy.groupsNotDrawn')}
                  </p>
                )
        )}
        {tab === 'bracket' && (
          <BracketTab
            pairs={pairs}
            matches={matches}
            canEdit={canEdit}
            onSetMatchScore={(id, a, b) => setTournamentScore({ matchId: id, scoreA: a, scoreB: b }, mutationToastHandlers(setSaveError))}
            onOpenModal={handleOpenModal}
            isFetching={isFetching}
            refetch={refetch}
          />
        )}
        {tab === 'standings' && (
          <StandingsTab
            pairs={pairs}
            groups={committedGroups}
            matches={matches}
          />
        )}
      </div>
    </div>
  )
}
