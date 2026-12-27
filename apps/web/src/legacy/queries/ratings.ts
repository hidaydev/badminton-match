// src/queries/ratings.ts — hooks rating (plan RATINGS_FRONTEND_PLAN.md §6.3)
import { useQuery } from '@tanstack/react-query'
import { getPlayerAchievements, getRankings, getPlayerRankPoints, getPlayerStatsRaw, listSessions, listTournaments, request, communityApiPath, toRatingPlayer } from './endpoints'
import type { V2PlayerStats, RatingPlayer, AchievementRow, RankPointsBoard, PlayerRankPoints, PlayerRecap } from './endpoints'
import { communityQueryKey } from './keys'
import { collectPages } from '../../api/paged'
import type { RatingSource, RatingSourcePage } from '@majadu/web-client'

// useRankings — papan poin publik (window bergulir, N entri terbaik).
export function useRankings(limit = 200, minSessions?: number) {
  return useQuery<RankPointsBoard>({
    queryKey: communityQueryKey('rankings', limit, minSessions),
    queryFn: ({ signal }) => getRankings(limit, minSessions, signal),
    staleTime: 1000 * 60,
  })
}

// usePlayerRankPoints — poin ranking satu pemain (halaman detail publik).
export function usePlayerRankPoints(playerId: string | undefined) {
  // `enabled` keeps the query from running without an id; the empty string is
  // the inert value here so the reader does not have to trust an assertion.
  const id = playerId ?? ''
  return useQuery<PlayerRankPoints>({
    queryKey: communityQueryKey('rankings', 'player', playerId),
    queryFn: ({ signal }) => getPlayerRankPoints(id, signal),
    enabled: id !== '',
    staleTime: 1000 * 60,
  })
}

export function useRatingPlayer(playerId: string | undefined) {
  // Same key as the career card: one `/players/{id}/stats` read serves both.
  const id = playerId ?? ''
  return useQuery<V2PlayerStats, Error, RatingPlayer>({
    queryKey: communityQueryKey('playerStats', id),
    queryFn: ({ signal }) => getPlayerStatsRaw(id, signal),
    select: toRatingPlayer,
    enabled: id !== '',
    staleTime: 1000 * 60,
  })
}

// useMyRecap — the year recap for this player, or null when the API does not
// serve one (not the owner, window closed, or nothing to show). It reads the
// same `/players/{id}/stats` key as the career card, so no extra request.
export function useMyRecap(playerId: string | undefined) {
  const id = playerId ?? ''
  return useQuery<V2PlayerStats, Error, PlayerRecap | null>({
    queryKey: communityQueryKey('playerStats', id),
    queryFn: ({ signal }) => getPlayerStatsRaw(id, signal),
    select: (stats) => stats.recap ?? null,
    enabled: id !== '',
    staleTime: 1000 * 60,
  })
}

export function useRatingPlayerAchievements(playerId: string | undefined) {
  const id = playerId ?? ''
  return useQuery<AchievementRow[]>({
    queryKey: communityQueryKey('ratings', 'player', playerId, 'achievements'),
    queryFn: ({ signal }) => getPlayerAchievements(id, signal),
    enabled: id !== '',
    staleTime: 1000 * 60,
  })
}

// RatingSourceRow — the admin row is grouped from the v2 event list.
export interface RatingSourceRow {
  source_id: string
  source_name: string
  /** True when `source_name` came from a session/tournament title rather than the kind+date fallback. */
  hasTitle: boolean
  source_kind: string
  source_date: string
  finalized: boolean
  ingested_at: string
  event_count: number
  /** The rating event behind the source; null when there is nothing to delete. */
  event_id: string | null
}

function sourceKindLabel(kind: string): string {
  if (kind === 'tournament' || kind.startsWith('tournament')) return 'Tournament'
  if (kind === 'manual') return 'Manual'
  return 'Session'
}

export function useRatingSources() {
  return useQuery<RatingSourceRow[]>({
    queryKey: communityQueryKey('ratings', 'sources'),
    queryFn: async ({ signal }) => {
      const [events, sessionsResult, tournamentsResult] = await Promise.all([
        collectPages<RatingSource>((offset, limit) =>
          request<RatingSourcePage>(
            'GET',
            communityApiPath('/rating-sources') + `?limit=${limit}&offset=${offset}`,
            undefined,
            signal,
          ),
        ),
        collectPages((offset, limit) =>
          listSessions({ limit, offset, signal }).then((page) => ({
            items: page.items,
            total: page.total,
            nextCursor: page.nextOffset !== null ? String(page.nextOffset) : '',
          })),
        ).catch(() => [] as Array<{ id: string; title: string }>),
        listTournaments(signal).catch(() => []),
      ])

      const titles = new Map<string, string>()
      for (const s of sessionsResult) {
        const title = s.title?.trim()
        if (s.id && title) titles.set(s.id, title)
      }
      for (const tm of tournamentsResult) {
        const name = tm.name?.trim()
        if (tm.id && name) titles.set(tm.id, name)
      }

      const grouped = new Map<string, RatingSourceRow>()
      for (const event of events) {
        const sourceId = event.sourceId || event.id
        // One event per source. A tournament that was never ingested still gets
        // a row, but it reports the tournament id as both ids and has no event
        // to delete.
        const eventId = event.id === sourceId ? null : event.id
        const current = grouped.get(sourceId)
        if (current === undefined) {
          const resolvedTitle = titles.get(sourceId)
          const kindLabel = sourceKindLabel(event.type)
          const fallbackName = event.date ? `${kindLabel} · ${event.date}` : kindLabel
          grouped.set(sourceId, {
            source_id: sourceId,
            source_name: resolvedTitle ?? fallbackName,
            hasTitle: resolvedTitle !== undefined,
            source_kind: event.type,
            source_date: event.date,
            finalized: event.finalized,
            ingested_at: event.finalizedAt ?? '',
            event_count: event.deltas,
            event_id: eventId,
          })
        } else {
          current.event_count += event.deltas
          current.finalized = current.finalized || event.finalized
          current.event_id = current.event_id ?? eventId
        }
      }
      return [...grouped.values()]
    },
  })
}
