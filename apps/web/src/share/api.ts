import { ApiError, request } from '../auth/api'

export type SharedSet = { a: number; b: number }

/** One game as a spectator sees it: names, not ids, and no roster behind it. */
export type SharedGame = {
  id: string
  round: number
  court: number
  sideA: string[]
  sideB: string[]
  scoreA: number | null
  scoreB: number | null
  sets?: SharedSet[]
  setsWonA?: number
  setsWonB?: number
  winner?: 'A' | 'B' | null
  status: string
}

/** The format the session was played in; absent from an older payload. */
export type SharedScoring = {
  preset: string
  label: string
  gamesToWin: number
  pointsToWin: number
  winBy: number
  maxPoints: number
  deuceAt: number | null
  changeEndsAt: number | null
}

/** One row of the session board, already ordered by the server. */
export type SharedStanding = {
  name: string
  wins: number
  losses: number
  pointsFor: number
  pointsAgainst: number
  diff: number
}

/** `GET /s/{code}`: the only read that works without a session. */
export type SharedSession = {
  /** `startTime`/`slotMinutes` are absent from a payload from an older build. */
  session: {
    id: string
    title: string
    date: string
    status: string
    startTime?: string
    slotMinutes?: number
  }
  community: { slug: string; name: string }
  games: SharedGame[]
  /** The session's frozen format; absent from an older payload. */
  scoring?: SharedScoring | null
  /** Same tally the in-app session screen shows; absent from older payloads. */
  standings?: { items: SharedStanding[] } | null
}

/** A full payload and the ETag to send back on the next poll. */
export type SharedRead = { session: SharedSession; etag: string | null }

/**
 * Reads the shared payload. Pass the ETag of the payload on screen: `null` means
 * the server says it is still current, so the caller keeps what it shows.
 */
export async function getSharedSession(code: string, etag?: string): Promise<SharedRead | null> {
  try {
    const { data, headers } = await request<SharedSession>(
      `/s/${encodeURIComponent(code)}`,
      etag ? { headers: { 'If-None-Match': etag } } : undefined,
      { includeHeaders: true },
    )
    return { session: data, etag: headers.get('ETag') }
  } catch (error) {
    if (error instanceof ApiError && error.status === 304) return null
    throw error
  }
}
