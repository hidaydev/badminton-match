import { decompressFromEncodedURIComponent } from 'lz-string'
import type { Player, SessionConfig, ScheduleSlot } from '../types'
import type { GeneratorResult } from '../generator'

export interface SharedSnapshot {
  sessionId: string
  session: SessionConfig
  players: Player[]
  schedule: ScheduleSlot[]
  lastResult: GeneratorResult
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Only the fields the shared view reads (quality.ts, the schedule and summary)
// are checked; a link is untrusted input and must not reach them malformed.
function isGeneratorResult(value: unknown): value is GeneratorResult {
  return (
    isRecord(value) &&
    Array.isArray(value.schedule) &&
    Array.isArray(value.unplacedFixMatches) &&
    isRecord(value.playCount) &&
    isRecord(value.sitCount) &&
    isRecord(value.partnerWith) &&
    isRecord(value.facedBy)
  )
}

function isSharedSnapshot(value: unknown): value is SharedSnapshot {
  return (
    isRecord(value) &&
    typeof value.sessionId === 'string' &&
    isRecord(value.session) &&
    Array.isArray(value.players) &&
    Array.isArray(value.schedule) &&
    isGeneratorResult(value.lastResult)
  )
}

export function decodeSnapshot(hash: string): SharedSnapshot | null {
  try {
    const raw = hash.startsWith('#') ? hash.slice(1) : hash
    if (!raw) return null
    const json = decompressFromEncodedURIComponent(raw)
    if (!json) return null
    const data: unknown = JSON.parse(json)
    return isSharedSnapshot(data) ? data : null
  } catch {
    return null
  }
}
