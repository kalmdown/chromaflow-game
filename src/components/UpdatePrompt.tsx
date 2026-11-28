import type { Updater } from '../hooks/useUpdater.ts'

/**
 * The "new version ready" toast.
 *
 * Without a visible prompt an installed PWA can sit on the version it was
 * first installed with indefinitely, so this is the only thing that keeps
 * home-screen copies current. It draws nothing until an update is waiting.
 */
export function UpdatePrompt({ updater }: { updater: Updater }) {
  if (!updater.needRefresh) return null

  return (
    <div className="update-toast" role="status" aria-live="polite">
      <span className="update-toast__text">A new version of Chromaflow is ready.</span>
      <div className="update-toast__actions">
        <button type="button" className="button button--small" onClick={updater.dismiss}>
          Later
        </button>
        <button
          type="button"
          className="button button--small button--primary"
          onClick={updater.applyUpdate}
        >
          Reload
        </button>
      </div>
    </div>
  )
}
