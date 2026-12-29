import { useCallback, useEffect, useRef, useState } from 'react'

export interface AppUpdate {
  needRefresh: boolean
  applyUpdate: () => void
  dismiss: () => void
}

export interface AppUpdateOptions {
  reload?: () => void
  /** How often an open board asks the registration for a new worker. */
  updateIntervalMs?: number
}

/** The hall tablet stays on one screen all day, so this is its only poll. */
export const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000

function reloadPage() {
  window.location.reload()
}

// Watches the registration that vite-plugin-pwa installs in `prompt` mode.
// A worker that reaches `installed` while another one controls the page is
// waiting for SKIP_WAITING; until it gets that message the installed app stays
// on the old bundle. Without a service worker or a waiting worker this is a
// no-op, so the scoreboard keeps working in a plain browser.
export function useAppUpdate(options: AppUpdateOptions = {}): AppUpdate {
  const reload = options.reload ?? reloadPage
  const updateIntervalMs = options.updateIntervalMs ?? UPDATE_CHECK_INTERVAL_MS
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const reloadPending = useRef(false)

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return

    const container = navigator.serviceWorker
    let mounted = true
    let registration: ServiceWorkerRegistration | null = null
    let poll: ReturnType<typeof setInterval> | null = null

    const showWaiting = (worker: ServiceWorker) => {
      setWaiting(worker)
      setDismissed(false)
    }

    const onUpdateFound = () => {
      const worker = registration?.installing
      if (!worker) return
      worker.addEventListener('statechange', () => {
        if (!mounted) return
        if (worker.state === 'installed' && container.controller) showWaiting(worker)
      })
    }

    const onControllerChange = () => {
      if (reloadPending.current) reload()
    }

    container.addEventListener('controllerchange', onControllerChange)
    void container.ready.then(reg => {
      if (!mounted) return
      registration = reg
      if (reg.waiting && container.controller) showWaiting(reg.waiting)
      reg.addEventListener('updatefound', onUpdateFound)
      // The browser checks the worker script on navigation and roughly daily,
      // and this board never navigates. Ask explicitly so a deploy reaches a
      // device that has been open since the morning.
      if (typeof reg.update === 'function') {
        poll = setInterval(() => {
          void reg.update()
            .then(() => {
              // A dismissed worker stays in `waiting`; surface it again on each poll.
              if (mounted && reg.waiting && container.controller) showWaiting(reg.waiting)
            })
            .catch(() => {
              // Offline or a refused check; the next tick tries again.
            })
        }, updateIntervalMs)
      }
    })

    return () => {
      mounted = false
      if (poll !== null) clearInterval(poll)
      container.removeEventListener('controllerchange', onControllerChange)
      registration?.removeEventListener('updatefound', onUpdateFound)
    }
  }, [reload, updateIntervalMs])

  const applyUpdate = useCallback(() => {
    if (!waiting) return
    reloadPending.current = true
    waiting.postMessage({ type: 'SKIP_WAITING' })
    setWaiting(null)
  }, [waiting])

  const dismiss = useCallback(() => {
    setDismissed(true)
    setWaiting(null)
  }, [])

  return { needRefresh: waiting !== null && !dismissed, applyUpdate, dismiss }
}
