// src/utils/nameParser.ts: player name parser with a clarifying note in
// parentheses (...).

export interface ParsedPlayerName {
  baseName: string
  annotation: string | null
}

/**
 * Splits a player name into the main name (baseName) and an explanatory note
 * (annotation) when the name contains text in parentheses.
 *
 * Example:
 *   - "Arya (Shania)"       -> { baseName: "Arya", annotation: "Shania" }
 *   - "Arya (Dika)"         -> { baseName: "Arya", annotation: "Dika" }
 *   - "Andra (temen novian)"-> { baseName: "Andra", annotation: "temen novian" }
 *   - "Bowo"                -> { baseName: "Bowo", annotation: null }
 */
export function parsePlayerName(fullName: string | null | undefined): ParsedPlayerName {
  if (!fullName) return { baseName: '', annotation: null }
  const trimmed = fullName.trim()
  const match = trimmed.match(/^(.*?)\s*\((.*?)\)$/)
  if (match && match[1].trim()) {
    return {
      baseName: match[1].trim(),
      annotation: match[2].trim(),
    }
  }
  return { baseName: trimmed, annotation: null }
}

/**
 * Collect the baseNames that are DUPLICATED (used by more than one display name).
 * An annotation or `(i)` is only useful for ambiguous names: if a baseName
 * appears only once, the annotation is just noise (e.g. "Miqdad (Teman Ismet)"
 * when Miqdad is the only one). Compare case-insensitively.
 */
export function collectAmbiguousBaseNames(names: Iterable<string>): Set<string> {
  const counts = new Map<string, number>()
  for (const n of names) {
    const base = parsePlayerName(n).baseName.toLowerCase()
    if (!base) continue
    counts.set(base, (counts.get(base) ?? 0) + 1)
  }
  const out = new Set<string>()
  for (const [base, count] of counts) {
    if (count > 1) out.add(base)
  }
  return out
}

// combineAmbiguous: union the global (population) ambiguous set with the local
// context sets. A page must NOT replace the global set: a name that is
// ambiguous across the population stays ambiguous even when it appears once on
// this page (for example a single player's history lists the opponent
// "Arya (Dika)" while "Arya (Shania)" is not shown). The union is correct for
// both.
export function combineAmbiguous(
  global: ReadonlySet<string>,
  ...locals: ReadonlySet<string>[]
): ReadonlySet<string> {
  const out = new Set(global)
  for (const l of locals) for (const v of l) out.add(v)
  return out
}
