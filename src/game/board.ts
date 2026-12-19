import type { BoardState, ColorId, LevelDefinition, Tile, WallState } from './types.ts'

/**
 * Level rows are whitespace-separated cell tokens:
 *
 * - `0`–`6`          ordinary tile of that colour
 * - `.`              void (a hole in the board — never playable)
 * - `K<color>:<grp>` key tile
 * - `L<color>:<grp>` lock tile (starts locked)
 * - `S<color>`       shuffle tile
 * - `B<color>`       bomb tile
 * - `P<color>:<dye>` paint tile that dyes its neighbours `<dye>`
 * - `I<color>`       ice tile (starts frozen)
 * - `T<color>`       bonus-turn tile
 */
export function parseBoard(level: LevelDefinition): BoardState {
  const tiles: Tile[] = []
  if (level.rows.length !== level.height) {
    throw new Error(`Level ${level.id}: expected ${level.height} rows, got ${level.rows.length}`)
  }
  for (const row of level.rows) {
    const cells = row.trim().split(/\s+/)
    if (cells.length !== level.width) {
      throw new Error(`Level ${level.id}: expected ${level.width} cells, got "${row}"`)
    }
    for (const cell of cells) tiles.push(parseCell(cell, level))
  }
  const origin = originIndex(level)
  const at = ([x, y]: [number, number]) => y * level.width + x
  const origins = [origin, ...(level.extraOrigins ?? []).map(at)]
  const walls: WallState[] = (level.walls ?? []).map((wall) => ({
    path: wall.path.map(at),
    at: 0,
    dir: 1,
    loop: wall.loop === true,
  }))
  const board: BoardState = {
    width: level.width,
    height: level.height,
    tiles,
    ownedColor: tiles[origin].color,
    unlockedGroups: [],
    origin,
    origins,
    walls,
    ...(level.zone ? { zone: zoneIndices(level) } : {}),
  }
  for (const start of origins) {
    const [x, y] = [start % level.width, (start / level.width) | 0]
    const tile = tiles[start]
    if (!tile || tile.kind === 'void' || tile.kind === 'lock' || tile.kind === 'ice') {
      throw new Error(`Level ${level.id}: the origin tile (${x},${y}) must be playable`)
    }
    if (tile.color !== board.ownedColor) {
      throw new Error(`Level ${level.id}: every start tile must share the first one's colour`)
    }
  }
  for (const wall of walls) {
    if (wall.path.some((i) => !tiles[i] || tiles[i].kind === 'void')) {
      throw new Error(`Level ${level.id}: a moving wall's path must run over playable tiles`)
    }
    if (origins.includes(wall.path[0])) {
      throw new Error(`Level ${level.id}: a moving wall cannot start on an origin`)
    }
  }
  claimOrigin(board)
  return board
}

/** Row-major indices of a level's target region, voids left out. */
function zoneIndices(level: LevelDefinition): number[] {
  const [zx, zy, zw, zh] = level.zone as [number, number, number, number]
  const out: number[] = []
  for (let y = zy; y < zy + zh; y++) {
    for (let x = zx; x < zx + zw; x++) out.push(y * level.width + x)
  }
  return out
}

/** Row-major index of the tile the flow grows from. */
export function originIndex(level: Pick<LevelDefinition, 'width' | 'origin'>): number {
  const [x, y] = level.origin ?? [0, 0]
  return y * level.width + x
}

function parseCell(cell: string, level: LevelDefinition): Tile {
  if (cell === '.') return { kind: 'void', color: 0, owned: false }

  const special = /^([KLSBPIT])(\d)(?::(\d+))?$/.exec(cell)
  if (special) {
    const [, mark, rawColor, rawGroup] = special
    const color = toColor(rawColor, level)
    if (mark === 'S') return { kind: 'shuffle', color, owned: false }
    if (mark === 'B') return { kind: 'bomb', color, owned: false }
    if (mark === 'I') return { kind: 'ice', color, owned: false }
    if (mark === 'T') return { kind: 'bonus', color, owned: false }
    if (mark === 'P') {
      if (rawGroup === undefined) {
        throw new Error(`Level ${level.id}: "${cell}" needs a dye colour, e.g. P3:1`)
      }
      return { kind: 'paint', color, owned: false, dye: toColor(rawGroup, level) }
    }
    if (rawGroup === undefined) {
      throw new Error(`Level ${level.id}: "${cell}" needs a group id, e.g. K3:1`)
    }
    const group = Number(rawGroup)
    return mark === 'K'
      ? { kind: 'key', color, owned: false, group }
      : { kind: 'lock', color, owned: false, group, locked: true }
  }

  if (/^\d$/.test(cell)) return { kind: 'normal', color: toColor(cell, level), owned: false }
  throw new Error(`Level ${level.id}: unrecognised cell token "${cell}"`)
}

function toColor(raw: string, level: LevelDefinition): ColorId {
  const value = Number(raw) as ColorId
  if (!level.colors.includes(value)) {
    throw new Error(`Level ${level.id}: colour ${value} is not in this level's palette`)
  }
  return value
}

/** Seeds the flow from every start tile and absorbs their same-coloured neighbours. */
function claimOrigin(board: BoardState): void {
  for (const start of board.origins) board.tiles[start].owned = true
  absorbConnected(board, board.ownedColor)
}

export function cloneBoard(board: BoardState): BoardState {
  return {
    width: board.width,
    height: board.height,
    tiles: board.tiles.map((t) => ({ ...t })),
    ownedColor: board.ownedColor,
    unlockedGroups: board.unlockedGroups.slice(),
    origin: board.origin,
    origins: board.origins,
    walls: board.walls.map((wall) => ({ ...wall })),
    ...(board.zone ? { zone: board.zone } : {}),
  }
}

/** Orthogonal neighbours only — diagonals never connect. */
export function neighbors(board: BoardState, index: number): number[] {
  const { width, height } = board
  const x = index % width
  const y = (index / width) | 0
  const out: number[] = []
  if (y > 0) out.push(index - width)
  if (y < height - 1) out.push(index + width)
  if (x > 0) out.push(index - 1)
  if (x < width - 1) out.push(index + 1)
  return out
}

/** A tile counts toward completion unless it is a hole in the board. */
export function isPlayable(tile: Tile): boolean {
  return tile.kind !== 'void'
}

/**
 * Locked locks and voids can never be absorbed. Everything else can be reached
 * some day — frozen ice included, it just takes an extra pick to crack first.
 */
export function isAbsorbable(tile: Tile): boolean {
  if (tile.kind === 'void') return false
  if (tile.kind === 'lock' && tile.locked) return false
  return true
}

/** Whether picking this tile's colour takes it right now, rather than cracking it. */
export function joinsNow(tile: Tile): boolean {
  return isAbsorbable(tile) && !(tile.kind === 'ice' && !tile.cracked)
}

/** Tiles sitting under a moving wall this turn: they neither join nor conduct. */
export function coveredTiles(board: BoardState): Set<number> {
  return new Set(board.walls.map((wall) => wall.path[wall.at]))
}

/** All 8 surrounding tiles, diagonals included — the reach of bombs and paint. */
export function ring(board: BoardState, index: number): number[] {
  const { width, height } = board
  const x = index % width
  const y = (index / width) | 0
  const out: number[] = []
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx
      const ny = y + dy
      if ((dx || dy) && nx >= 0 && ny >= 0 && nx < width && ny < height) out.push(ny * width + nx)
    }
  }
  return out
}

/**
 * Grows the owned region by every absorbable tile of `color` that is connected
 * to it. Returns the indices of the tiles that were newly absorbed.
 */
export function absorbConnected(board: BoardState, color: ColorId): number[] {
  const absorbed: number[] = []
  const queue: number[] = []
  const covered = board.walls.length > 0 ? coveredTiles(board) : null
  for (let i = 0; i < board.tiles.length; i++) {
    if (board.tiles[i].owned && !covered?.has(i)) queue.push(i)
  }
  const seen = new Uint8Array(board.tiles.length)
  for (const i of queue) seen[i] = 1

  while (queue.length > 0) {
    const index = queue.pop() as number
    for (const n of neighbors(board, index)) {
      if (seen[n]) continue
      const tile = board.tiles[n]
      if (!joinsNow(tile) || tile.color !== color || covered?.has(n)) continue
      seen[n] = 1
      tile.owned = true
      absorbed.push(n)
      queue.push(n)
    }
  }
  return absorbed
}

export function countUnowned(board: BoardState): number {
  let n = 0
  for (const tile of board.tiles) if (isPlayable(tile) && !tile.owned) n++
  return n
}

/**
 * Unowned tiles of `color` that the player can still reach some day. Locked
 * locks do not count while they remain locked.
 */
export function countAvailableColor(board: BoardState, color: ColorId): number {
  let n = 0
  for (const tile of board.tiles) {
    if (tile.owned || !isAbsorbable(tile)) continue
    if (tile.color === color) n++
  }
  return n
}

/** Colours that still exist among the reachable unowned tiles. */
export function remainingColors(board: BoardState): ColorId[] {
  const seen = new Set<ColorId>()
  for (const tile of board.tiles) {
    if (!tile.owned && isAbsorbable(tile)) seen.add(tile.color)
  }
  return [...seen].sort((a, b) => a - b)
}

/** Stable identity of a board position — used by the solver's memo table. */
export function boardKey(board: BoardState): string {
  let owned = ''
  let colors = ''
  for (const tile of board.tiles) {
    owned += tile.owned ? '1' : tile.cracked ? 'c' : '0'
    colors += tile.kind === 'void' ? '.' : String(tile.color)
  }
  const walls = board.walls.map((wall) => `${wall.at}${wall.dir > 0 ? '+' : '-'}`).join(',')
  return `${board.ownedColor}|${board.unlockedGroups.join(',')}|${owned}|${colors}|${walls}`
}

/**
 * Target-region levels: tiles of the zone that are not yet the target colour.
 * Owned tiles count as the flow's colour; a locked lock never counts as done.
 */
export function zoneLeft(board: BoardState, targetColor: ColorId): number {
  if (!board.zone) return 0
  let n = 0
  for (const i of board.zone) {
    const tile = board.tiles[i]
    if (tile.kind === 'void') continue
    const color = tile.owned ? board.ownedColor : tile.color
    if (color !== targetColor || (tile.kind === 'lock' && tile.locked)) n++
  }
  return n
}
