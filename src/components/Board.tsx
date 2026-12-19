import { memo } from 'react'
import type { MouseEvent } from 'react'
import { paletteEntry } from '../game/palette.ts'
import type { ThemeId } from '../game/palette.ts'
import { ColorGlyph } from './Glyph.tsx'
import { textureOf, tileStyle } from './tileStyle.ts'
import { isAbsorbable } from '../game/board.ts'
import type { BoardState, ColorId, Tile, WallState } from '../game/types.ts'
import type { TileMarks } from '../game/progress.ts'

interface BoardProps {
  board: BoardState
  theme: ThemeId
  marks: TileMarks
  /** Indices absorbed by the latest move — they get the pop animation. */
  justAbsorbed: number[]
  shuffling: boolean
  disabled: boolean
  /** Tapping a tile plays that tile's colour. */
  onPick: (color: ColorId) => void
}

export const Board = memo(function Board({
  board,
  theme,
  marks,
  justAbsorbed,
  shuffling,
  disabled,
  onPick,
}: BoardProps) {
  const fresh = new Set(justAbsorbed)
  const starts = new Set(board.origins)
  const slabs = new Map(board.walls.map((wall) => [wall.path[wall.at], heading(board, wall)]))
  const zone = board.zone ? new Set(board.zone) : null

  // Click handling is delegated to the grid rather than put on 64–121 buttons:
  // the palette is the keyboard/screen-reader path, so the tiles stay out of
  // the tab order and out of the accessibility tree entirely.
  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (disabled) return
    const hit = (event.target as HTMLElement).closest<HTMLElement>('[data-pick]')
    if (!hit) return
    onPick(Number(hit.dataset.pick) as ColorId)
  }

  return (
    <div
      className={`board${shuffling ? ' board--shuffling' : ''}`}
      style={{
        gridTemplateColumns: `repeat(${board.width}, 1fr)`,
        aspectRatio: `${board.width} / ${board.height}`,
      }}
      role="img"
      aria-label={describeBoard(board, theme)}
      onClick={handleClick}
    >
      {board.tiles.map((tile, index) => (
        <TileView
          key={index}
          tile={tile}
          theme={theme}
          isOrigin={starts.has(index)}
          fresh={fresh.has(index)}
          marks={marks}
          slab={slabs.get(index)}
          zoneEdges={zone?.has(index) ? zoneEdges(board, zone, index) : undefined}
          // A tile is a shortcut to its own colour, unless picking it would be
          // a no-op (already the owned colour), it is unreachable or a slab sits on it.
          pickable={
            !disabled &&
            !tile.owned &&
            isAbsorbable(tile) &&
            !slabs.has(index) &&
            tile.color !== board.ownedColor
          }
        />
      ))}
    </div>
  )
})

type Heading = 'up' | 'down' | 'left' | 'right'

/** Which way a moving wall steps next. */
function heading(board: BoardState, wall: WallState): Heading {
  let next = wall.at + wall.dir
  if (wall.loop) next = (wall.at + 1) % wall.path.length
  else if (next < 0 || next >= wall.path.length) next = wall.at - wall.dir
  const from = wall.path[wall.at]
  const to = wall.path[next] ?? from
  if (to === from - board.width) return 'up'
  if (to === from + board.width) return 'down'
  if (to === from - 1) return 'left'
  return 'right'
}

/** The sides of a zone tile that face out of the zone, e.g. "tl". */
function zoneEdges(board: BoardState, zone: Set<number>, index: number): string {
  const x = index % board.width
  const y = (index / board.width) | 0
  let edges = ''
  if (y === 0 || !zone.has(index - board.width)) edges += 't'
  if (x === board.width - 1 || !zone.has(index + 1)) edges += 'r'
  if (y === board.height - 1 || !zone.has(index + board.width)) edges += 'b'
  if (x === 0 || !zone.has(index - 1)) edges += 'l'
  return edges
}

interface TileProps {
  tile: Tile
  theme: ThemeId
  isOrigin: boolean
  fresh: boolean
  marks: TileMarks
  pickable: boolean
  /** Set when a moving wall sits on this tile: the way it slides next. */
  slab?: Heading
  /** Set on target-region tiles: the sides that face out of the region. */
  zoneEdges?: string
}

function TileView({ tile, theme, isOrigin, fresh, marks, pickable, slab, zoneEdges }: TileProps) {
  if (tile.kind === 'void') return <div className="tile tile--void" aria-hidden="true" />

  const locked = tile.kind === 'lock' && tile.locked === true
  const entry = paletteEntry(tile.color, theme)
  const showSymbols = marks === 'both' || marks === 'symbols'
  const classes = ['tile', `tile--${tile.kind}`]
  if (tile.owned) classes.push('is-owned')
  if (locked) classes.push('is-locked')
  // A tile is only ever absorbed once, so adding the class is enough to run
  // the pop animation exactly once — no re-keying needed.
  if (fresh) classes.push('is-fresh')
  if (isOrigin) classes.push('is-origin')
  if (pickable) classes.push('is-pickable')
  if (tile.kind === 'ice' && !tile.owned) classes.push(tile.cracked ? 'is-cracked' : 'is-frozen')
  if (slab) classes.push('is-slabbed')
  const live = !tile.owned && !tile.triggered

  return (
    <div
      className={classes.join(' ')}
      style={locked ? undefined : tileStyle(entry)}
      data-texture={locked ? undefined : textureOf(entry, marks)}
      data-pick={pickable ? tile.color : undefined}
    >
      <span className="tile__face">
        {locked ? (
          <span className="tile__glyph tile__glyph--lock">
            <LockMark />
            {groupBadge(tile.group)}
          </span>
        ) : (
          <>
            {showSymbols && (
              <span className="tile__glyph">
                <ColorGlyph color={tile.color} />
              </span>
            )}
            {tile.kind === 'key' && !tile.triggered && (
              <span className="tile__badge">
                <KeyMark />
                {groupBadge(tile.group)}
              </span>
            )}
            {tile.kind === 'shuffle' && !tile.triggered && (
              <span className="tile__badge tile__badge--shuffle">
                <ShuffleMark />
              </span>
            )}
            {tile.kind === 'bomb' && live && (
              <span className="tile__badge tile__badge--bomb">
                <BombMark />
              </span>
            )}
            {tile.kind === 'paint' && live && tile.dye !== undefined && (
              <span className="tile__badge tile__badge--paint">
                <PaintMark />
                <span className="tile__dye" style={tileStyle(paletteEntry(tile.dye, theme))}>
                  <ColorGlyph color={tile.dye} />
                </span>
              </span>
            )}
            {tile.kind === 'bonus' && live && (
              <span className="tile__badge tile__badge--bonus">
                <span className="tile__plus">+2</span>
              </span>
            )}
            {tile.kind === 'ice' && !tile.owned && (
              <span className="tile__frost" aria-hidden="true">
                <IceMark cracked={tile.cracked === true} />
              </span>
            )}
          </>
        )}
        {slab && (
          <span className={`tile__slab tile__slab--${slab}`}>
            <SlabArrow />
          </span>
        )}
        {zoneEdges && <span className={`tile__zone ${[...zoneEdges].map((e) => `z-${e}`).join(' ')}`} />}
      </span>
    </div>
  )
}

function groupBadge(group: number | undefined) {
  return group === undefined ? null : <span className="tile__group">{group}</span>
}

/* Tile marks are drawn inline so the game ships with no image assets. */

export function KeyMark({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" focusable="false">
      {/* Chunky round bow with a hole, a stubby shaft and two rounded teeth. */}
      <path
        fillRule="evenodd"
        fill="currentColor"
        d="M5.6 1.2a4.4 4.4 0 1 1 0 8.8 4.4 4.4 0 0 1 0-8.8zm0 2.6a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z"
      />
      <path
        d="M8.4 8.4 13.8 13.8 M10.9 10.9 12.6 9.2 M12.6 12.6 14.2 11"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function LockMark({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" focusable="false">
      <path
        d="M5 7.4V5.4a3 3 0 0 1 6 0v2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Plump body with a keyhole cut through it. */}
      <path
        fillRule="evenodd"
        fill="currentColor"
        d="M4.6 6.6h6.8a2.4 2.4 0 0 1 2.4 2.4v3.4a2.4 2.4 0 0 1-2.4 2.4H4.6a2.4 2.4 0 0 1-2.4-2.4V9a2.4 2.4 0 0 1 2.4-2.4zM8 8.9a1.2 1.2 0 0 0-.6 2.24v1.36a.6.6 0 0 0 1.2 0v-1.36A1.2 1.2 0 0 0 8 8.9z"
      />
      <path d="M4.3 8.3h1.6" stroke="#fff" strokeOpacity="0.45" strokeWidth="1" strokeLinecap="round" />
    </svg>
  )
}

export function ShuffleMark({ size = 15 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" focusable="false">
      <path
        d="M1.5 4.5h3.2l5.6 7h3.2M1.5 11.5h3.2l5.6-7h3.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path d="M12 2.6 14.6 4.5 12 6.4z M12 9.6 14.6 11.5 12 13.4z" fill="currentColor" />
    </svg>
  )
}

export function BombMark({ size = 15 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" focusable="false">
      {/* Round body, a stubby cap and a fuse with a spark. */}
      <circle cx="7" cy="9.6" r="5" fill="currentColor" />
      <path d="M9.6 4.6 11 3.2" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M11.4 2.8c.8-.9 2-.9 2.6-.2" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M5 8.2a2.4 2.4 0 0 1 1.6-1.4" stroke="#fff" strokeOpacity="0.5" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

export function PaintMark({ size = 15 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" focusable="false">
      {/* A fat drop with a splash beside it. */}
      <path d="M7 1.6c2.6 3.2 4.4 5.6 4.4 7.8a4.4 4.4 0 0 1-8.8 0c0-2.2 1.8-4.6 4.4-7.8z" fill="currentColor" />
      <circle cx="13.2" cy="4.2" r="1.4" fill="currentColor" />
      <path d="M5 10a2.2 2.2 0 0 0 1.4 2" stroke="#fff" strokeOpacity="0.5" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

export function IceMark({ size = 16, cracked = false }: { size?: number; cracked?: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" focusable="false">
      {cracked ? (
        <path
          d="M2 3 6.4 7.2 4.6 9.4 8.4 14 M6.4 7.2 10.6 5.4 14 2.4 M10.6 5.4 11.8 10 14.4 11.6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M8 1.5v13M2.4 4.75l11.2 6.5M2.4 11.25l11.2-6.5M6.2 2.6 8 4l1.8-1.4M6.2 13.4 8 12l1.8 1.4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  )
}

export function SlabArrow({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" focusable="false">
      <path d="M3 8h9M8.6 4.2 12.4 8l-3.8 3.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Screen-reader summary of the position. The tile mosaic is decorative detail;
 * what matters non-visually is how much is left and what it is made of.
 */
function describeBoard(board: BoardState, theme: ThemeId): string {
  let owned = 0
  let left = 0
  let locked = 0
  const counts = new Map<ColorId, number>()
  for (const tile of board.tiles) {
    if (tile.kind === 'void') continue
    if (tile.owned) {
      owned++
      continue
    }
    left++
    if (tile.kind === 'lock' && tile.locked) locked++
    else counts.set(tile.color, (counts.get(tile.color) ?? 0) + 1)
  }
  const breakdown = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([color, count]) => `${count} ${paletteEntry(color, theme).name}`)
    .join(', ')
  const lockNote = locked > 0 ? `, ${locked} still locked` : ''
  const frozen = board.tiles.filter((t) => t.kind === 'ice' && !t.owned).length
  const iceNote = frozen > 0 ? `, ${frozen} ice` : ''
  const slabNote = board.walls.length > 0 ? `, ${board.walls.length} sliding slab${board.walls.length === 1 ? '' : 's'}` : ''
  return (
    `Board: ${owned} tiles in your flow, ${left} remaining` +
    `${breakdown ? ` (${breakdown})` : ''}${lockNote}${iceNote}${slabNote}.`
  )
}
