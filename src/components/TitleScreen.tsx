import { useState } from 'react'
import { TitleBoard } from './TitleBoard.tsx'
import type { UpdateCheck } from '../hooks/useUpdater.ts'

interface TitleScreenProps {
  onPlay: () => void
  onLevels: () => void
  onHowToPlay: () => void
  onSettings: () => void
  onTransferSave: () => void
  onResetProgress: () => void
  onCheckForUpdate: () => Promise<UpdateCheck>
  clearedCount: number
  totalLevels: number
  totalStars: number
  hasProgress: boolean
  continueLabel: string
  reducedMotion: boolean
}

export function TitleScreen({
  onPlay,
  onLevels,
  onHowToPlay,
  onSettings,
  onTransferSave,
  onResetProgress,
  onCheckForUpdate,
  clearedCount,
  totalLevels,
  totalStars,
  hasProgress,
  continueLabel,
  reducedMotion,
}: TitleScreenProps) {
  const [check, setCheck] = useState<UpdateCheck | 'checking' | null>(null)

  const checkForUpdate = async () => {
    setCheck('checking')
    setCheck(await onCheckForUpdate())
  }

  return (
    <main className="screen screen--title">
      <div className="title-card card">
        <TitleBoard reducedMotion={reducedMotion} />

        <h1 className="title">
          Chroma<span className="title__accent">flow</span>
        </h1>
        <p className="title__tag">
          A turn-limited flood puzzle. Spread your colour across the board — and land on the right
          hue at the very end.
        </p>

        <div className="title__actions">
          <button type="button" className="button button--primary button--big" onClick={onPlay}>
            {continueLabel}
          </button>
          <button type="button" className="button" onClick={onLevels}>
            Levels
          </button>
          <button type="button" className="button" onClick={onHowToPlay}>
            How to play
          </button>
          <button type="button" className="button" onClick={onSettings}>
            Settings
          </button>
        </div>

        <p className="title__stats">
          {clearedCount} / {totalLevels} levels cleared · {totalStars} / {totalLevels * 3} stars
        </p>

        <div className="title__minor">
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={onTransferSave}
          >
            Back up / transfer
          </button>
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={onResetProgress}
            disabled={!hasProgress}
          >
            Reset progress
          </button>
        </div>

        <button
          type="button"
          className="title__version"
          onClick={() => void checkForUpdate()}
          disabled={check === 'checking' || check === 'updating'}
          title="Check for a newer version and load it"
        >
          v{__APP_VERSION__}
          {check && <span aria-live="polite"> · {CHECK_LABELS[check]}</span>}
        </button>
      </div>
    </main>
  )
}

const CHECK_LABELS: Record<UpdateCheck | 'checking', string> = {
  checking: 'checking…',
  current: 'up to date',
  offline: 'offline, try later',
  updating: 'updating…',
}
