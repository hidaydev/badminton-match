export type { CloudSnapshot, PlayerSummary } from '../types'
export type { TournamentSnapshot } from '../utils/tournament'

export interface SessionMeta {
  id: string
  title: string
  date: string
  playerCount: number
  totalGames: number
  locked: boolean
  /** Server status; absent on rows stored before it was read. */
  status?: string
}

export interface PlayerStats {
  name: string
  playerId?: string
  gamesPlayed: number
  wins: number
  losses: number
  pointsFor: number
  pointsAgainst: number
  // share_code is the join key to the points ranking entry (used to mark which
  // sessions feed the calculation).
  sessions: { id: string; share_code?: string; date: string; title: string; absent?: boolean }[]
  topPartners: { name: string; count: number; wins: number; losses: number }[]
  topOpponents: { name: string; count: number; wins: number; losses: number }[]
  // Tournament career stats, computed from the normalized tournament tables (V2).
  tournamentStats: {
    gamesPlayed: number
    wins: number
    losses: number
    tournaments: { id?: string; name: string; share_code?: string; date: string; games: number; wins: number; losses: number }[]
    topPartners: { name: string; count: number; wins: number }[]
    topOpponents: { name: string; count: number; wins: number }[]
  }
}
