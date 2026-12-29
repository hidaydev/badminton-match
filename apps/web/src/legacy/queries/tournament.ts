import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getTournament, listTournaments, createTournament, publishTournament, type TournamentMeta } from './endpoints'
import {
  DEFAULT_TEAM_COURTS,
  type AnyTournamentSnapshot,
  type TeamInfo,
  type TeamMatch,
  type TeamTournamentSnapshot,
} from '../utils/teamTournament'
import type { GroupId, TournamentPair } from '../utils/tournament'
import {
  GROUP_IDS,
  generateGroupMatches,
  initKnockoutMatches,
  propagateBracket,
  assignGroupPics,
} from '../utils/tournament'
import { useOptimisticMutation, useOptimisticTournamentMutation } from './useOptimisticMutation'
import { communityQueryKey } from './keys'

/** Tournament list (metadata) for the list page. */
export function useListTournaments() {
  return useQuery<TournamentMeta[]>({
    queryKey: communityQueryKey('tournaments'),
    queryFn: ({ signal }) => listTournaments(signal),
  })
}

export function useGetTournament(id: string) {
  return useQuery<AnyTournamentSnapshot | null>({
    queryKey: communityQueryKey('tournament', id),
    queryFn: ({ signal }) => getTournament(id, signal),
    enabled: !!id,
    staleTime: 1000 * 60,
    refetchOnWindowFocus: true,
  })
}

/** Creates a tournament (classic/team) and returns { id, snapshot } (id taken from Location). */
export function useCreateTournament() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (snap: AnyTournamentSnapshot) => createTournament(snap),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: communityQueryKey('tournaments') })
    },
  })
}

export function useConfirmGroups(id: string) {
  return useOptimisticTournamentMutation<{
    localGroups: Record<GroupId, string[]>
    name: string
    date: string
    pairs: TournamentPair[]
  }>(
    id,
    (current, { localGroups, name, date, pairs }) => {
      const groupMatches = GROUP_IDS.flatMap((g) => generateGroupMatches(g, localGroups[g]))
      const allMatches = [...groupMatches, ...initKnockoutMatches()]
      const propagated = propagateBracket(allMatches, localGroups)
      const newMatches = assignGroupPics(pairs, localGroups, propagated)
      return {
        version: current?.version,
        name,
        date,
        pairs,
        groups: localGroups,
        matches: newMatches,
      }
    },
  )
}

export function useSetTournamentScore(id: string) {
  return useOptimisticTournamentMutation<{ matchId: string; scoreA: number; scoreB: number }>(
    id,
    (current, { matchId, scoreA, scoreB }) => {
      if (!current) return null
      const updated = current.matches.map((m) =>
        m.id === matchId ? { ...m, scoreA, scoreB } : m
      )
      const propagated = propagateBracket(updated, current.groups)
      return { ...current, matches: propagated }
    },
  )
}

/** Patch of a team tournament snapshot that may be published. */
export interface TeamTournamentPatch {
  matches?: TeamMatch[]
  teams?: TeamInfo[]
}

/**
 * Publishes a TEAM-format tournament patch through the queries path, using the same optimistic
 * update + OCC retry/rebase as the classic mutation in this file.
 * `version` is always taken from the cache so it stays race-safe (do not fetch separately).
 */
export function usePublishTeamTournament(id: string) {
  return useOptimisticMutation<TeamTournamentSnapshot, TeamTournamentPatch>(
    id,
    {
      queryKey: communityQueryKey('tournament', id),
      fetchSnapshot: async (tournamentId) => {
        const snap = await getTournament(tournamentId)
        return snap && snap.format === 'team' ? snap : null
      },
      publish: async (tournamentId, snap) => {
        const out = await publishTournament(tournamentId, snap)
        return out.format === 'team' ? out : snap
      },
      optimisticUpdate: (current, patch) => {
        if (!current) return null
        return { ...current, ...patch, version: current.version }
      },
      // The team editor must always line up with the server when a save fails
      // (legacy behaviour).
      refetchOnAnyError: true,
    },
  )
}

/** Normalizes team matches from the server into the editor shape (courts & partai are cloned). */
export function normalizeTeamMatches(matches: TeamMatch[]): TeamMatch[] {
  return matches.map((m) => ({
    ...m,
    courts: m.courts ?? [...DEFAULT_TEAM_COURTS],
    partai: m.partai.map((p) => ({ ...p })),
  }))
}
