import { lazy, type ComponentType } from 'react'

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false
  const err = error as { name?: string; message?: string }
  const name = err.name ?? ''
  const msg = err.message ?? ''
  return (
    name === 'ChunkLoadError' ||
    /failed to fetch dynamically imported module/i.test(msg) ||
    /importing a module script failed/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg)
  )
}

const RETRY_KEY = 'majadu_chunk_reload_retry'

/**
 * The retry guard lives in sessionStorage. Storage can be blocked or throw
 * (private modes, disabled storage); without it the page must not reload, so
 * a blocked store means no retry, never a broken route.
 */
function retryStore(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

function clearRetryGuard() {
  try {
    retryStore()?.removeItem(RETRY_KEY)
  } catch {
    // Blocked storage has nothing to clear.
  }
}

/**
 * safeLazy — Wrapper untuk React.lazy yang otomatis men-trigger window.location.reload()
 * saat terjadi error chunk loading (misal: akibat deployment baru di Vercel yang mengubah hash bundle JS).
 *
 * Menggunakan sessionStorage guard ('majadu_chunk_reload_retry') agar tidak infinite loop
 * jika koneksi user memang benar-benar offline/terputus.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function safeLazy<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      const page = await factory()
      clearRetryGuard()
      return page
    } catch (error) {
      if (typeof window !== 'undefined' && isChunkLoadError(error)) {
        const store = retryStore()
        if (store !== null) {
          try {
            if (!store.getItem(RETRY_KEY)) {
              store.setItem(RETRY_KEY, 'true')
              window.location.reload()
              return new Promise<{ default: T }>(() => {})
            }
            store.removeItem(RETRY_KEY)
          } catch {
            // Storage refused the guard; reloading without it could loop, so fall through.
          }
        }
      }
      throw error
    }
  })
}
