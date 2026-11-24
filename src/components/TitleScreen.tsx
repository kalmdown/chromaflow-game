import { TitleBoard } from './TitleBoard.tsx'

interface TitleScreenProps {
  onPlay: () => void
  onLevels: () => void
  onHowToPlay: () => void
  onTransferSave: () => void
  onResetProgress: () => void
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
  onTransferSave,
  onResetProgress,
  clearedCount,
  totalLevels,
  totalStars,
  hasProgress,
  continueLabel,
  reducedMotion,
}: TitleScreenProps) {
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
      </div>
    </main>
  )
}
