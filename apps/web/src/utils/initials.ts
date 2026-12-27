/**
 * Return up to 2 uppercase initials from a player or display name. A
 * parenthesised note ("Surya (Dika)") is an annotation, not part of the name,
 * so it is left out: "Surya (Dika)" gives "SU", not "S(".
 */
export function initials(name: string): string {
  const base = name.replace(/\([^)]*\)/g, ' ').trim()
  const parts = base.split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}
