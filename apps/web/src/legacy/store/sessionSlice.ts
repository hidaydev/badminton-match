import type { SessionConfig, CourtTime, SessionScoring } from '../types'
import { toTimeString, createCourtTime } from '../types'
import { timeToMinutes, minutesToTime, todayLocal } from '../utils/time'
import type { SetState } from './index'
import { RESET_GENERATED } from './reset'

const DEFAULT_SLOT_MINUTES = 20
const DEFAULT_START = '09:00'
const DEFAULT_END = '11:00'
const DEFAULT_COURT_TIMES: CourtTime[] = [
  { start: toTimeString(DEFAULT_START), end: toTimeString(DEFAULT_END) },
  { start: toTimeString(DEFAULT_START), end: toTimeString(DEFAULT_END) },
]

/**
 * The slot grid is laid out from `sessionStart`, the earliest moment a court
 * can play, so the two must not disagree. Editing the court hours alone used to
 * leave the origin at its old value: the generator then offset every game by
 * the difference (a 19:00 court on a 09:00 start placed the first game at slot
 * 30) and the session and the public share both drew hours of empty rows before
 * the first match. Every write that changes `courtTimes` goes through here.
 */
function withCourtTimes(session: SessionConfig, courtTimes: CourtTime[]): SessionConfig {
  if (courtTimes.length === 0) return { ...session, courtTimes }
  const earliest = Math.min(...courtTimes.map((ct) => timeToMinutes(ct.start)))
  return { ...session, courtTimes, sessionStart: toTimeString(minutesToTime(earliest)) }
}

function makeDefaultSession(): SessionConfig {
  return {
    title: '',
    // WIB rather than UTC, to match the backend auto-lock which uses
    // Asia/Jakarta; toISOString can go back a day between 00:00 and 06:59 WIB.
    date: todayLocal(),
    courts: 2,
    sessionStart: toTimeString(DEFAULT_START),
    slotMinutes: DEFAULT_SLOT_MINUTES,
    courtTimes: DEFAULT_COURT_TIMES,
    playerCount: 8,
    courtNames: [],
    locked: false,
  }
}

export interface SessionSlice {
  sessionId: string
  session: SessionConfig

  setCourts: (n: number) => void
  setSessionStart: (time: string) => void
  setSlotMinutes: (min: number) => void
  setCourtTime: (index: number, start: string, end: string) => void
  setPlayerCount: (n: number) => void
  setCourtName: (index: number, name: string) => void
  setTitle: (title: string) => void
  setDate: (date: string) => void
  setScoringPreset: (scoring?: SessionScoring) => void
  lockSession: () => void
  resetSession: () => void
}

export function generateId() {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 9)
}

export const createSessionSlice = (
  set: SetState
): SessionSlice => ({
  sessionId: generateId(),
  session: makeDefaultSession(),

  setCourts: (n) =>
    set((s) => {
      if (n === s.session.courts) return s
      const prev = s.session.courtTimes
      // A new court's default follows sessionStart; end must not fall before start
      // (e.g. sessionStart 13:00 while the old default was hardcoded to 11:00).
      const defaultEnd = timeToMinutes(s.session.sessionStart) >= timeToMinutes(DEFAULT_END)
        ? toTimeString(minutesToTime(timeToMinutes(s.session.sessionStart) + s.session.slotMinutes))
        : toTimeString(DEFAULT_END)
      const courtTimes = Array.from({ length: n }, (_, i) => prev[i] ?? { start: s.session.sessionStart, end: defaultEnd })
      return {
        session: withCourtTimes({ ...s.session, courts: n }, courtTimes),
        ...RESET_GENERATED,
      }
    }),

  setSessionStart: (time) =>
    set((s) => {
      if (s.session.sessionStart === time) return s
      const courtTimes = s.session.courtTimes.map((ct) => ({
        start: timeToMinutes(ct.start) < timeToMinutes(time) ? toTimeString(time) : ct.start,
        end: timeToMinutes(ct.end) <= timeToMinutes(time)
          ? toTimeString(minutesToTime(timeToMinutes(time) + s.session.slotMinutes))
          : ct.end,
      }))
      return {
        session: {
          ...s.session,
          sessionStart: toTimeString(time),
          courtTimes,
        },
        ...RESET_GENERATED,
      }
    }),

  setSlotMinutes: (min) =>
    set((s) => {
      if (s.session.slotMinutes === min) return s
      return {
        session: {
          ...s.session,
          slotMinutes: min,
        },
        ...RESET_GENERATED,
      }
    }),

  setCourtTime: (index, start, end) =>
    set((s) => {
      try {
        const ct = createCourtTime(start, end)
        const prev = s.session.courtTimes[index]
        // Same value: do not reset schedule/scores (e.g. blur on an unchanged input).
        if (prev && prev.start === ct.start && prev.end === ct.end) return s
        const courtTimes = [...s.session.courtTimes]
        courtTimes[index] = ct
        return {
          session: withCourtTimes(s.session, courtTimes),
          ...RESET_GENERATED,
        }
      } catch (e) {
        // If validation fails, don't update - return current state
        // The UI should show the error to the user
        console.warn('Invalid court time:', e)
        return s
      }
    }),

  setPlayerCount: (n) =>
    set((s) => ({ session: { ...s.session, playerCount: Math.max(4, Math.min(60, n)) } })),

  setCourtName: (index, name) =>
    set((s) => {
      const courtNames = [...s.session.courtNames]
      courtNames[index] = name
      return { session: { ...s.session, courtNames } }
    }),

  setTitle: (title) =>
    set((s) => ({ session: { ...s.session, title } })),

  setDate: (date) =>
    set((s) => ({ session: { ...s.session, date } })),

  setScoringPreset: (scoring) =>
    set((s) => ({
      session: {
        ...s.session,
        ...(scoring
          ? { scoringPreset: scoring.preset, scoring }
          : { scoringPreset: undefined, scoring: undefined }),
      },
    })),

  lockSession: () =>
    set((s) => ({ session: { ...s.session, locked: true } })),

  resetSession: () =>
    set(() => ({
      sessionId: generateId(),
      session: makeDefaultSession(),
      players: [],
      fixMatches: [],
      ...RESET_GENERATED,
      cloudSessionId: null,
      cloudVersion: null,
      absentPlayers: [],
      pendingPublish: null,
    })),
})
