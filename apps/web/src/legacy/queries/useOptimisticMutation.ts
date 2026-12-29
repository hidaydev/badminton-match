// src/queries/useOptimisticMutation.ts
// Factory hook for mutations with optimistic updates. Generic over sessions and
// tournaments, which both follow the same pattern: read cache, optimistic set,
// publish snapshot, refetch/invalidate, rollback plus version-mismatch refetch.

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { getSession, publishSession, getTournament, publishTournament } from './endpoints'
import type { CloudSnapshot, TournamentSnapshot } from './types'
import type { TeamTournamentSnapshot } from '../utils/teamTournament'
import { isVersionMismatch, isLockedError, isContentionError } from './errors'
import { communityQueryKey } from './keys'

/** Snapshot that gets published: session or tournament (classic & team). */
type Snapshot = CloudSnapshot | TournamentSnapshot | TeamTournamentSnapshot

interface OptimisticMutationOptions<TData extends Snapshot, TVars> {
  /** Snapshot query key (`communityQueryKey('session', id)` or `('tournament', id)`). */
  queryKey: readonly unknown[]
  /**
   * Fetches the latest snapshot from the server.
   * Used for the onSuccess refetch and the version-mismatch refetch.
   */
  fetchSnapshot: (id: string) => Promise<TData | null>
  /** Publishes the snapshot to the server. */
  publish: (id: string, snap: TData) => Promise<TData>
  /**
   * Optimistic update: takes the cached snapshot and vars, returns the optimistic version.
   * It may also BUILD a new snapshot from vars ("build" mode); in that case the
   * cached snapshot is only used to read the version.
   *
   * Set `applyOptimistic` to false for non-deterministic mutations (e.g. random
   * shuffle): onMutate then only cancels the query, without setQueryData. A throw
   * here can only happen in mutationFn (clean).
   */
  optimisticUpdate: (old: TData | null, vars: TVars) => TData | null
  /** Default true. false = no optimistic set (cancel + publish only). */
  applyOptimistic?: boolean
  /** Optional callback after a successful publish (e.g. an extra invalidation). */
  onSuccessCallback?: () => Promise<void>
  /**
   * Refetches the snapshot after any error (not only OCC/lock). Used by callers
   * whose editor must always match the server when a save fails (the old
   * TeamTournamentPage behaviour). Default false, so other mutations still refetch
   * only on a version or lock conflict.
   */
  refetchOnAnyError?: boolean
}

/**
 * Generic optimistic mutation factory.
 *
 * Flow:
 *  1. onMutate: cancel query → save previous → set optimistic update
 *  2. mutationFn: publish the snapshot from the cache (carries version → race-safe)
 *  3. onError: rollback → on version mismatch, refetch from the server
 *  4. onSuccess: refetch from the server (not setQueryData, to avoid races)
 *
 * TOCTOU note: every publish uses the snapshot from the CACHE, which carries the
 * `version` of the last fetch; the server checks it (40001). Never publish a
 * separate fresh-get result (open race window).
 */
export function useOptimisticMutation<TData extends Snapshot, TVars = unknown>(
  id: string,
  options: OptimisticMutationOptions<TData, TVars>,
) {
  const queryClient = useQueryClient()
  const { queryKey, fetchSnapshot, publish, optimisticUpdate, applyOptimistic = true, onSuccessCallback, refetchOnAnyError = false } = options

  return useMutation({
    mutationFn: async (vars: TVars) => {
      // Read from the cache (onMutate already updated it). Do NOT apply the
      // optimistic write again!
      const current = queryClient.getQueryData<TData>(queryKey)
      if (!current) throw new Error('no data')
      try {
        return await publish(id, current)
      } catch (error) {
        // Version mismatch / contention → rebase the user's intent onto the LATEST
        // server snapshot, then retry (the version is correct and other writers' changes stay intact).
        // Do NOT retry from the optimistic cache: that cache was built from stale state,
        // so a retry would overwrite other writers' changes (lost update, audit 2026-09-12).
        //
        // The retry lives here, not in onError: a publish that succeeds on the
        // second try must leave the mutation in `success`, otherwise the caller
        // reports "Failed to save" for a save that worked (FE-44).
        if (!isVersionMismatch(error) && !isContentionError(error)) throw error
        const fresh = await fetchSnapshot(id)
        if (!fresh) throw error
        const retried = optimisticUpdate(fresh, vars)
        if (!retried) throw error
        queryClient.setQueryData(queryKey, retried)
        return await publish(id, retried)
      }
    },
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueryData<TData>(queryKey)
      if (applyOptimistic) {
        queryClient.setQueryData<TData | null>(queryKey, (old) => optimisticUpdate(old ?? null, vars))
      }
      return { previous, vars }
    },
    onError: async (_err, _vars, context) => {
      // Rollback on failure
      if (context?.previous !== undefined) {
        queryClient.setQueryData(queryKey, context.previous)
      }
      // Refetch on version mismatch / contention / lock
      if (refetchOnAnyError || isVersionMismatch(_err) || isContentionError(_err) || isLockedError(_err)) {
        try {
          await queryClient.fetchQuery<TData | null>({
            queryKey,
            queryFn: () => fetchSnapshot(id),
          })
        } catch {
          // ignore — stale cache is better than nothing
        }
      }
    },
    onSuccess: async (data) => {
      // Commit the server response (the newest version + 1) to the cache
      // synchronously, so back-to-back or fast mutations cannot race.
      if (data) {
        queryClient.setQueryData(queryKey, data)
      } else {
        await queryClient.fetchQuery<TData | null>({
          queryKey,
          queryFn: () => fetchSnapshot(id),
        })
      }
      if (onSuccessCallback) await onSuccessCallback()
    },
  })
}

// ── Session-specific wrapper (backward compatible) ─────────────────────────
// Keeps the useOptimisticSessionMutation API that many hooks already use.

export function useOptimisticSessionMutation<TVars = unknown>(
  sessionId: string,
  optimisticUpdate: (old: CloudSnapshot, vars: TVars) => CloudSnapshot,
  onSuccessCallback?: () => Promise<void>,
) {
  return useOptimisticMutation<CloudSnapshot, TVars>(
    sessionId,
    {
      queryKey: communityQueryKey('session', sessionId),
      fetchSnapshot: (id) => getSession(id),
      publish: (id, snap) => publishSession(id, snap),
      optimisticUpdate: (old, vars) => {
        if (!old) throw new Error('no data')
        return optimisticUpdate(old, vars)
      },
      onSuccessCallback,
    },
  )
}

// ── Tournament-specific wrapper (CLASSIC format) ────────────────────────────

export function useOptimisticTournamentMutation<TVars = unknown>(
  tournamentId: string,
  optimisticUpdate: (old: TournamentSnapshot | null, vars: TVars) => TournamentSnapshot | null,
  onSuccessCallback?: () => Promise<void>,
  applyOptimistic = true,
) {
  return useOptimisticMutation<TournamentSnapshot, TVars>(
    tournamentId,
    {
      queryKey: communityQueryKey('tournament', tournamentId),
      // Narrow to classic: the team format uses a separate mutation (Phase 5).
      fetchSnapshot: async (id) => {
        const s = await getTournament(id)
        return s && s.format !== 'team' ? s : null
      },
      publish: async (id, snap) => {
        const out = await publishTournament(id, snap)
        return out.format !== 'team' ? out : snap
      },
      optimisticUpdate,
      onSuccessCallback,
      applyOptimistic,
    },
  )
}
