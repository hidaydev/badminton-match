// src/components/AnnotatedPlayerName.tsx: renders a player's base name and,
// when ambiguous in the roster/session (e.g. "Arya (Dika)" vs "Arya (Shania)"),
// shows the disambiguator inline in dim secondary text so players never need
// to tap a tiny (i) icon courtside.
import { parsePlayerName } from '../utils/nameParser'
import { useAmbiguousNames } from '../context/AmbiguousNamesContext'

interface AnnotatedPlayerNameProps {
  name: string
  className?: string
  annotationClassName?: string
}

export default function AnnotatedPlayerName({
  name,
  className = '',
  annotationClassName = 'text-fg-dim font-normal text-2xs',
}: AnnotatedPlayerNameProps) {
  const { baseName, annotation } = parsePlayerName(name)
  const ambiguousNames = useAmbiguousNames()

  const isAmbiguous = ambiguousNames.has(baseName.toLowerCase())

  if (!annotation || !isAmbiguous) {
    return <span className={className}>{baseName}</span>
  }

  return (
    <span
      className={`inline-flex items-baseline gap-1 min-w-0 max-w-full ${className}`}
      title={name}
    >
      <span className="min-w-0 break-words">{baseName}</span>
      <span className={`shrink-0 ${annotationClassName}`}>{annotation}</span>
    </span>
  )
}
