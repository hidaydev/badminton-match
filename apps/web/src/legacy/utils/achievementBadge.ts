// src/utils/achievementBadge.ts: maps medal data to its visual badge.
import { EVENT_TONES } from '../config/achievements'
import { t, type MessageKey } from '../../i18n'

// MedalIcon: the glyph name. Every medal has its own icon so none repeat; the
// badge carries no text, so the icon plus the colour are the only markers.
// `medal:tournaments` shares the `flag` of a single-tournament medal: same
// family, and a count medal should not read as a different kind of thing.
export type MedalIcon =
  | 'check'
  | 'shuttlecock'
  | 'trophy'
  | 'flame'
  | 'team'
  | 'versus'
  | 'flag'
  | 'podium'
  | 'stairup'
  | 'chevrons'

// medalIcon — achievement_key → ikon.
export function medalIcon(key: string): MedalIcon {
  switch (key) {
    case 'medal:sessions':
      return 'check'
    case 'medal:games':
      return 'shuttlecock'
    case 'medal:wins':
      return 'trophy'
    case 'medal:streak':
      return 'flame'
    case 'medal:partners':
      return 'team'
    case 'medal:opponents':
      return 'versus'
    case 'medal:rank':
      return 'podium'
    case 'medal:rank_streak':
      return 'stairup'
    case 'medal:tournaments':
      return 'flag'
    case 'medal:tier':
      return 'chevrons'
  }
  if (key.startsWith('tournament:')) return 'flag'
  return 'trophy'
}

// isEventKey — badge event (satu per event) vs milestone bertingkat.
// Season badges were removed together with the retirement of the season
// concept (2026-09-29).
export function isEventKey(key: string): boolean {
  return key.startsWith('tournament:')
}

// Milestone rung names, Bronze (level 1) to Onyx (level 5), from the dictionary.
const MEDAL_TIER_KEYS: readonly MessageKey[] = [
  'legacy.achievement.tierBronze',
  'legacy.achievement.tierSilver',
  'legacy.achievement.tierGold',
  'legacy.achievement.tierPlatinum',
  'legacy.achievement.tierOnyx',
]

/** Number of milestone rungs on the ladder. */
export const MEDAL_TIER_COUNT = MEDAL_TIER_KEYS.length

// medalTierName: the localized name of milestone rung `level` (1..5). Levels
// outside the ladder clamp to the nearest rung.
export function medalTierName(level: number): string {
  const idx = Math.max(0, Math.min(MEDAL_TIER_COUNT - 1, level - 1))
  return t(MEDAL_TIER_KEYS[idx])
}

// hashSeed: a simple deterministic hash (FNV-1a) of an id.
export function hashSeed(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h)
}

// eventTone: the deterministic unique colour for an event medal (tournament).
export function eventTone(seed: string): string {
  return EVENT_TONES[hashSeed(seed) % EVENT_TONES.length]
}

// seedFromKey: take the event id out of an achievement_key when the badge is an
// event medal.
export function seedFromKey(key: string): string | undefined {
  const prefix = 'tournament:'
  if (key.startsWith(prefix)) return key.slice(prefix.length)
  return undefined
}
