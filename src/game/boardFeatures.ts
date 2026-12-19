/**
 * Board-building pieces for the newer mechanics: the spiral, maze and islands
 * shapes, mirrored layouts, and the placement of bombs, paint, ice, bonus
 * turns, moving walls, target regions and second starting points.
 *
 * Pure and browser-safe, so an in-browser generator can use them as well as
 * `scripts/generate-levels.ts`. Every function takes and returns its RNG seed
 * and draws nothing when its feature is not asked for, which keeps the boards
 * of levels that do not use these features exactly as they were.
 */
import { nextInt } from './rng.ts'
import type { ColorId } from './types.ts'

export type FeatureShape = 'spiral' | 'maze' | 'islands'

/** `mirror` copies the left half onto the right; `kaleidoscope` mirrors both ways. */
export type Symmetry = 'mirror' | 'kaleidoscope'

const STEPS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

/** BFS walking distance from `from` through `passable`; -1 = unreachable. */
export function walkDistances(
  width: number,
  height: number,
  passable: boolean[],
  from: number | number[],
): Int32Array {
  const dist = new Int32Array(width * height).fill(-1)
  const queue = Array.isArray(from) ? from.slice() : [from]
  for (const i of queue) dist[i] = 0
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]
    const x = i % width
    const y = (i / width) | 0
    for (const [dx, dy] of STEPS) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
      const n = ny * width + nx
      if (!passable[n] || dist[n] >= 0) continue
      dist[n] = dist[i] + 1
      queue.push(n)
    }
  }
  return dist
}

// ---------------------------------------------------------------- shapes ---

/** Which tiles one of the newer shapes keeps. The maze and islands are seeded. */
export function featureShapeMask(shape: FeatureShape, width: number, height: number, seed: number): boolean[] {
  switch (shape) {
    case 'spiral':
      return spiralMask(width, height)
    case 'maze':
      return mazeMask(width, height, seed)
    case 'islands':
      return islandsMask(width, height, seed)
  }
}

/**
 * A square spiral: a one-tile wall winds inward, leaving a corridor two tiles
 * wide from the outside edge to the middle. The flow has to go all the way
 * round; there is no cutting across.
 */
function spiralMask(width: number, height: number): boolean[] {
  const mask: boolean[] = new Array(width * height).fill(true)
  const wall = (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < width && y < height) mask[y * width + x] = false
  }
  const pitch = 3
  let top = 2
  let right = width - 3
  let bottom = height - 3
  let from = 0
  for (let k = 0; ; k++) {
    const left = 2 + pitch * k
    if (right - from < 1 || bottom < top) break
    for (let x = from; x <= right; x++) wall(x, top)
    for (let y = top; y <= bottom; y++) wall(right, y)
    if (right - left < 1 || bottom - top < 2) break
    for (let x = right; x >= left; x--) wall(x, bottom)
    const nextTop = top + pitch
    if (bottom - nextTop < 1) break
    for (let y = bottom; y >= nextTop; y--) wall(left, y)
    from = left
    top = nextTop
    right -= pitch
    bottom -= pitch
  }
  return mask
}

/**
 * A maze of 2×2 rooms behind one-tile walls, carved by a seeded depth-first
 * walk and then braided: about one in five of the remaining walls are knocked
 * through so there is more than one way round. Leftover edge strips are cut.
 */
function mazeMask(width: number, height: number, seed: number): boolean[] {
  const mask: boolean[] = new Array(width * height).fill(false)
  const open = (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < width && y < height) mask[y * width + x] = true
  }
  const cols = Math.floor((width + 1) / 3)
  const rows = Math.floor((height + 1) / 3)
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) open(cx * 3 + dx, cy * 3 + dy)
    }
  }
  /** Knocks through the wall between room (cx,cy) and its neighbour in (dx,dy). */
  const knock = (cx: number, cy: number, dx: number, dy: number) => {
    if (dx) for (const k of [0, 1]) open(cx * 3 + (dx > 0 ? 2 : -1), cy * 3 + k)
    else for (const k of [0, 1]) open(cx * 3 + k, cy * 3 + (dy > 0 ? 2 : -1))
  }

  let s = seed
  const seen = new Uint8Array(cols * rows)
  const stack = [0]
  seen[0] = 1
  const linked = new Set<string>()
  while (stack.length > 0) {
    const cell = stack[stack.length - 1]
    const cx = cell % cols
    const cy = (cell / cols) | 0
    const next = STEPS.filter(([dx, dy]) => {
      const nx = cx + dx
      const ny = cy + dy
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !seen[ny * cols + nx]
    })
    if (next.length === 0) {
      stack.pop()
      continue
    }
    const pick = nextInt(s, next.length)
    s = pick.seed
    const [dx, dy] = next[pick.value]
    knock(cx, cy, dx, dy)
    linked.add(`${Math.min(cell, cell + dx + dy * cols)}-${Math.max(cell, cell + dx + dy * cols)}`)
    const n = (cy + dy) * cols + cx + dx
    seen[n] = 1
    stack.push(n)
  }

  // Braid: knock through about one in five of the walls the walk left standing.
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        if (cx + dx >= cols || cy + dy >= rows) continue
        const a = cy * cols + cx
        const b = (cy + dy) * cols + cx + dx
        if (linked.has(`${a}-${b}`)) continue
        const roll = nextInt(s, 5)
        s = roll.seed
        if (roll.value === 0) knock(cx, cy, dx, dy)
      }
    }
  }
  return mask
}

/**
 * Islands: a grid of solid blocks with their corners rounded off, separated by
 * two-tile channels and joined by one-tile bridges. The bridges form a seeded
 * spanning tree plus one extra crossing, so every island is reachable and
 * there is a choice of route.
 */
function islandsMask(width: number, height: number, seed: number): boolean[] {
  const mask: boolean[] = new Array(width * height).fill(false)
  const set = (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < width && y < height) mask[y * width + x] = true
  }
  const gap = 2
  // Islands narrower than four tiles stop reading as islands.
  const across = width >= 16 ? 3 : 2
  const down = height >= 16 ? 3 : 2
  const spanX = (width - gap * (across - 1)) / across
  const spanY = (height - gap * (down - 1)) / down
  const boxes: { x0: number; y0: number; x1: number; y1: number }[] = []
  for (let by = 0; by < down; by++) {
    for (let bx = 0; bx < across; bx++) {
      const x0 = Math.round(bx * (spanX + gap))
      const y0 = Math.round(by * (spanY + gap))
      const x1 = Math.round(bx * (spanX + gap) + spanX) - 1
      const y1 = Math.round(by * (spanY + gap) + spanY) - 1
      boxes.push({ x0, y0, x1, y1 })
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const corner = (x === x0 || x === x1) && (y === y0 || y === y1)
          if (!corner) set(x, y)
        }
      }
    }
  }

  // Candidate bridges between side-by-side islands, then a seeded spanning tree.
  const edges: [number, number][] = []
  for (let by = 0; by < down; by++) {
    for (let bx = 0; bx < across; bx++) {
      const i = by * across + bx
      if (bx + 1 < across) edges.push([i, i + 1])
      if (by + 1 < down) edges.push([i, i + across])
    }
  }
  let s = seed
  const order = edges.slice()
  for (let i = order.length - 1; i > 0; i--) {
    const r = nextInt(s, i + 1)
    s = r.seed
    ;[order[i], order[r.value]] = [order[r.value], order[i]]
  }
  const root = boxes.map((_, i) => i)
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])))
  const chosen: [number, number][] = []
  const spare: [number, number][] = []
  for (const [a, b] of order) {
    if (find(a) !== find(b)) {
      root[find(a)] = find(b)
      chosen.push([a, b])
    } else {
      spare.push([a, b])
    }
  }
  if (spare.length > 0) chosen.push(spare[0])

  for (const [a, b] of chosen) {
    const A = boxes[a]
    const B = boxes[b]
    if (b === a + 1) {
      const lo = Math.max(A.y0, B.y0) + 1
      const hi = Math.min(A.y1, B.y1) - 1
      const r = nextInt(s, Math.max(1, hi - lo + 1))
      s = r.seed
      const y = lo + r.value
      for (let x = A.x1 + 1; x < B.x0; x++) set(x, y)
    } else {
      const lo = Math.max(A.x0, B.x0) + 1
      const hi = Math.min(A.x1, B.x1) - 1
      const r = nextInt(s, Math.max(1, hi - lo + 1))
      s = r.seed
      const x = lo + r.value
      for (let y = A.y1 + 1; y < B.y0; y++) set(x, y)
    }
  }
  return mask
}

// -------------------------------------------------------------- symmetry ---

/**
 * Copies colours across the board's centre line(s) in place, wherever both the
 * source and its mirror image are playable. The shape itself is not changed.
 */
export function applySymmetry(
  colors: (ColorId | null)[],
  width: number,
  height: number,
  symmetry: Symmetry,
): void {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sx = x
      let sy = y
      if (x >= Math.ceil(width / 2)) sx = width - 1 - x
      if (symmetry === 'kaleidoscope' && y >= Math.ceil(height / 2)) sy = height - 1 - y
      if (sx === x && sy === y) continue
      const i = y * width + x
      const from = colors[sy * width + sx]
      if (colors[i] !== null && from !== null) colors[i] = from
    }
  }
}

// -------------------------------------------------------- second origins ---

/**
 * A second starting point as far from the first as the board allows, by
 * walking distance, never a one-exit tip. A `preferred` tile (the origin's
 * mirror image, say) wins when it is playable.
 */
export function pickSecondOrigin(
  mask: boolean[],
  width: number,
  height: number,
  origin: number,
  preferred?: number,
): number {
  if (preferred !== undefined && mask[preferred] && preferred !== origin) return preferred
  const dist = walkDistances(width, height, mask, origin)
  let best = -1
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || exits(mask, width, height, i) < 2) continue
    if (best < 0 || dist[i] > dist[best]) best = i
  }
  return best
}

function exits(mask: boolean[], width: number, height: number, i: number): number {
  const x = i % width
  const y = (i / width) | 0
  return STEPS.filter(([dx, dy]) => {
    const nx = x + dx
    const ny = y + dy
    return nx >= 0 && ny >= 0 && nx < width && ny < height && mask[ny * width + nx]
  }).length
}

// ------------------------------------------------------------- specials ---

export interface FeaturePlan {
  bombs?: number
  /** Paint tiles; each dyes its ring a different colour from its own. */
  paints?: number
  /** Ice tiles in total, grown in clusters of `iceClusterSize`. */
  ice?: number
  iceClusterSize?: number
  bonuses?: number
  /** Wrap each bonus tile in a ring of locks whose key sits nearer the start. */
  bonusBehindLock?: boolean
  /**
   * Target-region levels: the bonus is optional. It goes in a side pocket off
   * the way to the zone (see `placeSideBonus`) instead of deep in the board.
   */
  bonusSkippable?: boolean
}

/**
 * Places the newer special tiles over a token grid in place. `tokens` holds
 * `.` for holes, plain digits for ordinary tiles and any specials already
 * placed; only plain digits are ever overwritten. `starts` are the flow's
 * start tiles and `nextGroup` the first free key/lock group number.
 */
export function placeFeatures(
  tokens: string[],
  width: number,
  height: number,
  starts: number[],
  palette: ColorId[],
  plan: FeaturePlan,
  nextGroup: number,
  seed: number,
): number {
  let s = seed
  const plain = (i: number) => /^\d$/.test(tokens[i]) && !starts.includes(i)
  const playable = tokens.map((t) => t !== '.')
  const dist = walkDistances(width, height, playable, starts)
  const reach = Math.max(...dist)
  const draw = <T,>(pool: T[]): T | undefined => {
    if (pool.length === 0) return undefined
    const pick = nextInt(s, pool.length)
    s = pick.seed
    return pool[pick.value]
  }
  const band = (lo: number, hi: number) =>
    tokens.map((_, i) => i).filter((i) => plain(i) && dist[i] >= lo && dist[i] <= hi)
  /** Plain neighbours of `i`, orthogonal only. */
  const around = (i: number) => {
    const x = i % width
    const y = (i / width) | 0
    const out: number[] = []
    for (const [dx, dy] of STEPS) {
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && ny >= 0 && nx < width && ny < height) out.push(ny * width + nx)
    }
    return out
  }

  // Bombs in the middle distance: far enough to be worth heading for, near
  // enough that the blast still matters.
  for (let n = 0; n < (plan.bombs ?? 0); n++) {
    const i = draw(band(Math.max(2, Math.round(reach * 0.25)), Math.round(reach * 0.75)))
    if (i === undefined) break
    tokens[i] = `B${tokens[i]}`
  }

  for (let n = 0; n < (plan.paints ?? 0); n++) {
    const i = draw(band(Math.max(2, Math.round(reach * 0.2)), Math.round(reach * 0.8)))
    if (i === undefined) break
    const own = Number(tokens[i]) as ColorId
    const dye = draw(palette.filter((c) => c !== own)) as ColorId
    tokens[i] = `P${own}:${dye}`
  }

  // Ice in small clusters, so a frozen patch can hold up a whole front.
  const clusterSize = Math.max(1, plan.iceClusterSize ?? 1)
  let iceLeft = plan.ice ?? 0
  while (iceLeft > 0) {
    const anchor = draw(band(2, reach))
    if (anchor === undefined) break
    const queue = [anchor]
    let grown = 0
    while (queue.length > 0 && grown < clusterSize && iceLeft > 0) {
      const i = queue.shift() as number
      if (!plain(i)) continue
      tokens[i] = `I${tokens[i]}`
      grown++
      iceLeft--
      queue.push(...around(i))
    }
  }

  // Bonus turns go deep: the furthest tiles from the start, so the player has
  // to commit to fetching one. Behind a lock, its ring is locked and the key
  // goes on the near half of the board.
  let group = nextGroup
  for (let n = 0; n < (plan.bonusSkippable ? 0 : (plan.bonuses ?? 0)); n++) {
    const deepest = Math.max(...band(0, reach).map((i) => dist[i]))
    const i = draw(band(Math.max(3, deepest - 1), deepest))
    if (i === undefined) break
    tokens[i] = `T${tokens[i]}`
    if (!plan.bonusBehindLock) continue
    const ring = around(i).filter(plain)
    const key = draw(band(2, Math.max(2, Math.round(reach * 0.45))))
    if (ring.length === 0 || key === undefined) continue
    for (const r of ring) tokens[r] = `L${tokens[r]}:${group}`
    tokens[key] = `K${tokens[key]}:${group}`
    group++
  }
  return s
}

/**
 * An optional bonus tile for a target-region level: outside the zone and off
 * the walk from the start to it, by a detour of a few tiles, so heading for
 * the zone never passes over it by accident. Returns the tile, or -1.
 */
export function placeSideBonus(
  tokens: string[],
  width: number,
  height: number,
  starts: number[],
  zone: [number, number, number, number],
  seed: number,
): { index: number; seed: number } {
  const [zx, zy, zw, zh] = zone
  const inZone = (i: number) => {
    const x = i % width
    const y = (i / width) | 0
    return x >= zx && x < zx + zw && y >= zy && y < zy + zh
  }
  const playable = tokens.map((t) => t !== '.')
  const fromStart = walkDistances(width, height, playable, starts)
  const zoneTiles = tokens.map((_, i) => i).filter((i) => playable[i] && inZone(i))
  const fromZone = walkDistances(width, height, playable, zoneTiles)
  const direct = Math.min(...zoneTiles.map((i) => fromStart[i]))
  const pool = tokens
    .map((_, i) => i)
    .filter((i) => {
      if (!/^\d$/.test(tokens[i]) || starts.includes(i) || inZone(i)) return false
      const detour = fromStart[i] + fromZone[i] - direct
      return fromStart[i] >= 3 && fromZone[i] >= 2 && detour >= 3 && detour <= 8
    })
  if (pool.length === 0) return { index: -1, seed }
  const pick = nextInt(seed, pool.length)
  const index = pool[pick.value]
  tokens[index] = `T${tokens[index]}`
  return { index, seed: pick.seed }
}

// ----------------------------------------------------------------- walls ---

/**
 * Moving walls: straight runs of `length` playable tiles, kept clear of the
 * start tiles and of each other, that a wall bounces along. Returns paths as
 * `[x, y]` lists, the order a `LevelDefinition` stores them in.
 */
export function placeWalls(
  tokens: string[],
  width: number,
  height: number,
  starts: number[],
  count: number,
  length: number,
  seed: number,
): { walls: { path: [number, number][] }[]; seed: number } {
  let s = seed
  const playable = tokens.map((t) => t !== '.')
  const dist = walkDistances(width, height, playable, starts)
  const used = new Set<number>()
  const walls: { path: [number, number][] }[] = []
  for (let n = 0; n < count; n++) {
    const runs: number[][] = []
    for (let i = 0; i < tokens.length; i++) {
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const run: number[] = []
        for (let k = 0; k < length; k++) {
          const x = (i % width) + dx * k
          const y = ((i / width) | 0) + dy * k
          if (x >= width || y >= height) break
          const j = y * width + x
          if (!playable[j] || used.has(j) || dist[j] < 2) break
          run.push(j)
        }
        if (run.length === length) runs.push(run)
      }
    }
    if (runs.length === 0) break
    const pick = nextInt(s, runs.length)
    s = pick.seed
    const run = runs[pick.value]
    for (const j of run) used.add(j)
    walls.push({ path: run.map((j) => [j % width, (j / width) | 0]) })
  }
  return { walls, seed: s }
}

// ----------------------------------------------------------------- zones ---

/**
 * A target region of `zw`×`zh` tiles as far from the start as possible, by
 * walking distance to its nearest tile. Only rectangles that are mostly
 * playable count, and at least two of their tiles must not already be the
 * target colour, so the zone is never finished before the first move.
 */
export function placeZone(
  tokens: string[],
  width: number,
  height: number,
  starts: number[],
  zw: number,
  zh: number,
  targetColor: ColorId,
): [number, number, number, number] | null {
  const playable = tokens.map((t) => t !== '.')
  const dist = walkDistances(width, height, playable, starts)
  let best: [number, number, number, number] | null = null
  let bestScore = -1
  for (let y = 0; y + zh <= height; y++) {
    for (let x = 0; x + zw <= width; x++) {
      let cells = 0
      let wrong = 0
      let near = Infinity
      for (let yy = y; yy < y + zh; yy++) {
        for (let xx = x; xx < x + zw; xx++) {
          const i = yy * width + xx
          if (!playable[i]) continue
          if (starts.includes(i)) near = -1
          cells++
          const color = Number((/\d/.exec(tokens[i]) as RegExpExecArray)[0])
          if (color !== targetColor || tokens[i].startsWith('L')) wrong++
          near = Math.min(near, dist[i])
        }
      }
      if (cells < zw * zh * 0.75 || wrong < 2 || near < 0) continue
      if (near > bestScore) {
        bestScore = near
        best = [x, y, zw, zh]
      }
    }
  }
  return best
}
