import { useCallback, useEffect, useRef } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

/** How often a long-running installed copy re-checks for a new build. */
const UPDATE_CHECK_MS = 60 * 60 * 1000

/** How long a manual check waits for a newer build to finish downloading. */
const INSTALL_WAIT_MS = 20 * 1000

/** What a manual check found; 'updating' means the page is about to reload. */
export type UpdateCheck = 'current' | 'offline' | 'updating'

export interface Updater {
  needRefresh: boolean
  dismiss: () => void
  applyUpdate: () => void
  /** Asks the live site for its version and reloads into it when it is newer. */
  checkNow: () => Promise<UpdateCheck>
}

/**
 * Service-worker registration, shared by the "new version ready" toast and the
 * version button on the title screen. Registration is a side effect of the
 * hook, so App calls it once, on every screen.
 */
export function useUpdater(): Updater {
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined)
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return
      registration.current = reg
      // Without this a new version is only noticed on a navigation, and an
      // installed app is suspended and resumed for days without one — so a
      // home-screen copy could sit on an old build long after a deploy.
      const check = () => {
        if (document.visibilityState === 'visible' && navigator.onLine) {
          void reg.update().catch(() => {})
        }
      }
      document.addEventListener('visibilitychange', check)
      setInterval(check, UPDATE_CHECK_MS)
    },
  })

  // The check below waits on this across renders, so it reads a ref.
  const waiting = useRef(needRefresh)
  useEffect(() => {
    waiting.current = needRefresh
  }, [needRefresh])

  const checkNow = useCallback(async (): Promise<UpdateCheck> => {
    if (!navigator.onLine) return 'offline'
    try {
      const response = await fetch('/version.json', { cache: 'no-store' })
      if (response.ok) {
        const live = (await response.json()) as { commit?: string }
        if (live.commit === __APP_COMMIT__) return 'current'
      }
    } catch {
      return 'offline'
    }
    // A newer build is live (or the dev server has no version file). Without a
    // service worker a plain reload fetches it; with one, the new worker has
    // to finish installing before it can take over.
    const reg = registration.current
    if (!reg) {
      window.location.reload()
      return 'updating'
    }
    await reg.update().catch(() => {})
    const deadline = Date.now() + INSTALL_WAIT_MS
    while (!waiting.current && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
    if (waiting.current) void updateServiceWorker(true)
    else window.location.reload()
    return 'updating'
  }, [updateServiceWorker])

  return {
    needRefresh,
    dismiss: () => setNeedRefresh(false),
    applyUpdate: () => void updateServiceWorker(true),
    checkNow,
  }
}
