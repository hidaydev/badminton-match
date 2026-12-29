import { useEffect } from 'react'
import { getSaveErrorMessage } from '../queries/errors'

/**
 * Auto-clears `value` after `ms` milliseconds. This replaces the pattern that was
 * repeated in TournamentPage/TeamTournamentPage/GeneratePage/SharedSessionPage.
 * The timer is cleared when value changes or the component unmounts.
 */
export function useAutoDismiss<T>(value: T | null, setValue: (value: T | null) => void, ms: number) {
  useEffect(() => {
    if (!value) return
    const timer = setTimeout(() => setValue(null), ms)
    return () => clearTimeout(timer)
  }, [value, ms, setValue])
}

/**
 * Standard mutation handler: clears the toast on success and shows the message
 * from the error on failure. Used by SharedSessionPage & TournamentPage to avoid
 * repeating the onSuccess/onError pair.
 */
export function mutationToastHandlers(setSaveError: (message: string | null) => void) {
  return {
    onSuccess: () => setSaveError(null),
    onError: (error: unknown) => setSaveError(getSaveErrorMessage(error)),
  }
}
