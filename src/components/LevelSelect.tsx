import type { CSSProperties } from 'react'
import type { Track, TrackId } from '../game/catalogue.ts'
import { paletteEntry } from '../game/palette.ts'
import { isUnlocked } from '../game/progress.ts'
import type { SaveData } from '../game/progress.ts'
import { Stars } from './Stars.tsx'
import { ColorGlyph } from './Glyph.tsx'
import { LockMark } from './Board.tsx'
import type { LevelDefinition } from '../game/types.ts'

interface LevelSelectProps {
  save: SaveData
  tracks: readonly Track[]
  trackId: TrackId
  onTrackChange: (id: TrackId) => void
  onPlay: (levelId: number) => void
  onBack: () => void
}

export function LevelSelect({ save, tracks, trackId, onTrackChange, onPlay, onBack }: LevelSelectProps) {
  const track = tracks.find((t) => t.id === trackId) ?? tracks[0]
  return (
    <main className="screen screen--levels">
      <header className="screen__head">
        <button type="button" className="button button--ghost" onClick={onBack}>
          ← Menu
        </button>
        <h1 className="screen__title">Levels</h1>
        <span className="screen__spacer" />
      </header>

      <div className="track-tabs" role="tablist" aria-label="Level tracks">
        {tracks.map((t) => {
          const cleared = t.levels.filter((level) => save.records[String(level.id)]).length
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={t.id === track.id}
              className={`track-tab${t.id === track.id ? ' is-active' : ''}`}
              onClick={() => onTrackChange(t.id)}
            >
              {t.name}
              <small>
                {cleared}/{t.levels.length}
              </small>
            </button>
          )
        })}
      </div>

      <ul className="level-grid">
        {track.levels.map((level, index) => {
          const number = index + 1
          const record = save.records[String(level.id)]
          const unlocked = track.preview === true || isUnlocked(save, level.id, track.firstId)
          const target = paletteEntry(level.targetColor, level.theme)
          const style = { '--tile-color': target.hex, '--tile-shade': target.shade } as CSSProperties

          return (
            <li key={level.id}>
              <button
                type="button"
                className={`level-card${record ? ' is-done' : ''}${unlocked ? '' : ' is-locked'}`}
                style={style}
                disabled={!unlocked}
                onClick={() => onPlay(level.id)}
                aria-label={
                  unlocked
                    ? `Level ${number}, ${level.name}. Target colour ${target.name}. ` +
                      (record
                        ? `Cleared with ${record.stars} of 3 stars, best score ${record.bestScore}.`
                        : 'Not cleared yet.')
                    : `Level ${number} is locked. Clear level ${number - 1} first.`
                }
              >
                <span className="level-card__top">
                  <span className="level-card__num">{number}</span>
                  {record?.flawless && (
                    <span className="level-card__badge" title="Cleared without undo">
                      flawless
                    </span>
                  )}
                  {unlocked && <ShapeThumb level={level} />}
                </span>
                <span className="level-card__name">{unlocked ? level.name : 'Locked'}</span>
                {unlocked ? (
                  <>
                    <span className="level-card__palette" aria-hidden="true">
                      {level.colors.map((color) => (
                        <span
                          key={color}
                          className={`level-card__dot${color === level.targetColor ? ' is-target' : ''}`}
                          style={{ background: paletteEntry(color, level.theme).hex }}
                        />
                      ))}
                    </span>
                    <span className="level-card__meta">
                      <span className="level-card__target">
                        <ColorGlyph color={level.targetColor} />
                      </span>
                      {level.width}×{level.height} · {level.turnLimit} turns
                    </span>
                    <Stars earned={record?.stars ?? 0} />
                  </>
                ) : (
                  <span className="level-card__lock" aria-hidden="true">
                    <LockMark size={20} />
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </main>
  )
}

/** The board's outline in miniature, so a shaped level reads before it opens. */
function ShapeThumb({ level }: { level: LevelDefinition }) {
  const cells: [number, number][] = []
  level.rows.forEach((row, y) =>
    row.split(/\s+/).forEach((cell, x) => {
      if (cell !== '.') cells.push([x, y])
    }),
  )
  // A full rectangle has no outline worth showing.
  if (cells.length === level.width * level.height) return null
  return (
    <svg
      className="level-card__shape"
      viewBox={`0 0 ${level.width} ${level.height}`}
      aria-hidden="true"
    >
      {cells.map(([x, y]) => (
        <rect key={`${x},${y}`} x={x + 0.08} y={y + 0.08} width={0.84} height={0.84} rx={0.18} />
      ))}
    </svg>
  )
}
