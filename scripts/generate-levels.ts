/**
 * Offline level-catalogue builder (development only — not part of the app).
 *
 *   npm run levels:build
 *
 * Each entry below describes a hand-tuned level *shape*: board size, palette,
 * layout family, special-tile placement and a difficulty budget. The script
 * lays out the board deterministically, searches for a real solution with the
 * engine itself, tightens the turn limit around that solution and writes
 * `src/game/levels.ts`. Nothing is emitted unless a solution was found, so the
 * shipped catalogue cannot contain an unwinnable board.
 */
import { writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'
import { findSolution, profileSolution, replaySolution } from '../src/game/solver.ts'
import { nextInt, nextRandom } from '../src/game/rng.ts'
import { originIndex } from '../src/game/board.ts'
import { BONUS_TURNS, applyMove, createGame } from '../src/game/engine.ts'
import {
  applySymmetry,
  featureShapeMask,
  pickSecondOrigin,
  placeFeatures,
  placeSideBonus,
  placeWalls,
  placeZone,
} from '../src/game/boardFeatures.ts'
import type { FeaturePlan, FeatureShape, Symmetry } from '../src/game/boardFeatures.ts'
import type { ColorId, LevelDefinition, LevelHint } from '../src/game/types.ts'
import type { ThemeId } from '../src/game/palette.ts'

export type Layout =
  | 'blobs'
  | 'bands'
  | 'rings'
  | 'patchwork'
  | 'weave'
  | 'quadrants'
  | 'gradient'
  | 'veins'
export type Shape =
  | 'full'
  | 'atoll'
  | 'cross'
  | 'frame'
  | 'serpentine'
  | 'pillars'
  | 'teeth'
  | 'hourglass'
  | 'rooms'
  | FeatureShape

/** Bombs, paint, ice and bonus turns come from `FeaturePlan` (boardFeatures.ts). */
interface SpecialPlan extends FeaturePlan {
  /** Number of key/lock groups; each group gets one key and a lock cluster. */
  lockGroups?: number
  lockClusterSize?: number
  shuffles?: number
  /** Moving walls, each bouncing along a straight run of `wallLength` tiles. */
  walls?: number
  wallLength?: number
}

export interface LevelSpec {
  name: string
  theme: ThemeId
  width: number
  height: number
  colors: ColorId[]
  target: ColorId
  layout: Layout
  shape: Shape
  seed: number
  /** Extra turns granted on top of the discovered solution. */
  slack: number
  /** Acceptable reference-solution length; the seed is re-rolled to hit it. */
  moves: [number, number]
  /**
   * Where the flow starts. `rim` (default) is a seeded draw from the board's
   * rim; `corner` pins it to the top-left so the tutorial levels all start in
   * the same place the how-to-play describes.
   */
  origin?: 'rim' | 'corner'
  specials?: SpecialPlan
  /** Mirrors the colour layout across the board's centre line(s). */
  symmetry?: Symmetry
  /** Two starts a second flow from the far side (or the mirror image of the origin). */
  starts?: 1 | 2
  /** Target region of this many tiles across and down, placed far from the start. */
  zone?: [number, number]
  /** A mechanic this level introduces — shown as a rule. */
  rule?: string
  /** Advice — shown as a tip. */
  tip?: string
}

const FIVE: ColorId[] = [0, 1, 2, 3, 4]
const SIX: ColorId[] = [0, 1, 2, 3, 4, 5]
const SEVEN: ColorId[] = [0, 1, 2, 3, 4, 5, 6]

export const SPECS: LevelSpec[] = [
  // 1-3 - basic flood-fill, forgiving.
  {
    name: 'First Ripple', theme: 'tide', width: 8, height: 8, colors: FIVE, target: 2,
    layout: 'blobs', shape: 'full', seed: 1041, origin: 'corner', slack: 5, moves: [6, 10],
    rule: 'Pick a colour. Your region takes it and swallows every touching tile of that colour.',
  },
  {
    name: 'Open Water', theme: 'tide', width: 8, height: 8, colors: FIVE, target: 4,
    layout: 'blobs', shape: 'full', seed: 2207, origin: 'corner', slack: 5, moves: [7, 11],
    rule: 'Big absorptions are worth more. Four tiles or more in one turn starts a combo.',
  },
  {
    name: 'Slow Tide', theme: 'tide', width: 8, height: 8, colors: FIVE, target: 0,
    layout: 'bands', shape: 'full', seed: 3313, origin: 'corner', slack: 4, moves: [7, 12],
    tip: 'Bands fall fastest when you work along them instead of across them.',
  },

  // 4-6 - the final-colour rule, taught explicitly.
  {
    name: 'Save the Last Drop', theme: 'reservoir', width: 8, height: 8, colors: FIVE, target: 3,
    layout: 'blobs', shape: 'full', seed: 4127, origin: 'corner', slack: 4, moves: [7, 12],
    rule: 'Your flow must FINISH on the target colour, so keep target tiles on the board until the end.',
  },
  {
    name: 'Held Back', theme: 'reservoir', width: 9, height: 9, colors: FIVE, target: 1,
    layout: 'patchwork', shape: 'full', seed: 5231, origin: 'corner', slack: 4, moves: [8, 13],
    rule: 'If you absorb the very last unclaimed target tiles while others remain, the level is lost.',
  },
  {
    name: 'Reserve', theme: 'reservoir', width: 9, height: 9, colors: FIVE, target: 4,
    layout: 'rings', shape: 'full', seed: 6421, origin: 'corner', slack: 3, moves: [8, 14],
    tip: 'Count the target tiles before you commit. One of them has to survive to the final move.',
  },

  // 7-10 - tighter budgets, a sixth colour. Classic boards stay full squares;
  // the shaped boards live in the Shapes track.
  {
    name: 'Riptide', theme: 'canyon', width: 9, height: 9, colors: SIX, target: 5,
    layout: 'blobs', shape: 'full', seed: 7013, slack: 3, moves: [9, 16],
  },
  {
    name: 'Deep Water', theme: 'atoll', width: 10, height: 10, colors: SIX, target: 2,
    layout: 'rings', shape: 'full', seed: 8117, slack: 3, moves: [8, 15],
  },
  {
    name: 'Crosscurrent', theme: 'canyon', width: 10, height: 10, colors: SIX, target: 0,
    layout: 'quadrants', shape: 'full', seed: 9227, slack: 3, moves: [9, 17],
  },
  {
    name: 'Dune Sea', theme: 'dunes', width: 10, height: 10, colors: SIX, target: 3,
    layout: 'gradient', shape: 'full', seed: 10333, slack: 3, moves: [9, 16],
  },

  // 11-14 - keys and locks.
  {
    name: 'Iron Gate', theme: 'forge', width: 9, height: 9, colors: FIVE, target: 2,
    layout: 'blobs', shape: 'full', seed: 11071, slack: 4, moves: [8, 15],
    specials: { lockGroups: 1, lockClusterSize: 5 },
    rule: 'Grey tiles are locked. Absorb the matching key tile to open them.',
  },
  {
    name: 'Two Keys', theme: 'forge', width: 10, height: 10, colors: FIVE, target: 1,
    layout: 'patchwork', shape: 'full', seed: 12157, slack: 3, moves: [10, 17],
    specials: { lockGroups: 2, lockClusterSize: 4 },
    rule: 'Each key opens only its own group. The number on the lock tells you which.',
  },
  {
    name: 'Vault', theme: 'forge', width: 10, height: 10, colors: SIX, target: 4,
    layout: 'rings', shape: 'full', seed: 13217, slack: 3, moves: [10, 18],
    specials: { lockGroups: 2, lockClusterSize: 5 },
  },
  {
    name: 'Deadbolt', theme: 'forge', width: 10, height: 10, colors: SIX, target: 5,
    layout: 'quadrants', shape: 'full', seed: 14251, slack: 3, moves: [10, 18],
    specials: { lockGroups: 2, lockClusterSize: 6 },
  },

  // 15-18 - shuffles, then everything at once.
  {
    name: 'Static', theme: 'signal', width: 10, height: 10, colors: SIX, target: 0,
    layout: 'veins', shape: 'full', seed: 15277, slack: 4, moves: [10, 18],
    specials: { shuffles: 1 },
    rule: 'A shuffle tile re-deals every unclaimed ordinary tile the moment you absorb it.',
  },
  {
    name: 'Interference', theme: 'signal', width: 10, height: 10, colors: SIX, target: 3,
    layout: 'bands', shape: 'full', seed: 16333, slack: 3, moves: [10, 19],
    specials: { shuffles: 2 },
  },
  {
    name: 'Locked Static', theme: 'signal', width: 11, height: 11, colors: SIX, target: 1,
    layout: 'patchwork', shape: 'full', seed: 17389, slack: 3, moves: [11, 19],
    specials: { lockGroups: 1, lockClusterSize: 5, shuffles: 1 },
  },
  {
    name: 'Chromaflow', theme: 'spectrum', width: 11, height: 11, colors: SEVEN, target: 6,
    layout: 'weave', shape: 'full', seed: 18397, slack: 2, moves: [12, 20],
    specials: { lockGroups: 2, lockClusterSize: 5, shuffles: 2 },
    tip: 'Keys, locks and shuffles together. Finish on Sand - and keep one Sand tile in reserve.',
  },
]

/** First id of the Shapes track. Ids stay unique across tracks, so saves key on them unchanged. */
export const SHAPES_FIRST_ID = 101

/**
 * The Shapes track: every shaped board three times over, in three rounds. Round
 * one is plain flood-fill, round two adds keys and locks, round three shuffles.
 * Some boards are wide or tall rather than square, and the four-room board is
 * only here.
 */
export const SHAPE_SPECS: LevelSpec[] = [
  // Round 1 - the shapes on their own.
  {
    name: 'Switchback', theme: 'canyon', width: 9, height: 10, colors: FIVE, target: 1,
    layout: 'blobs', shape: 'serpentine', seed: 21011, slack: 4, moves: [8, 14],
    tip: 'Walls with a gap at one end: work across, then back, then across again.',
  },
  {
    name: 'Crossroads', theme: 'canyon', width: 10, height: 10, colors: FIVE, target: 3,
    layout: 'quadrants', shape: 'cross', seed: 22013, slack: 4, moves: [8, 15],
    tip: 'The four arms only meet in the middle. Take the hub early or go round the long way.',
  },
  {
    name: 'Picture Frame', theme: 'reservoir', width: 10, height: 9, colors: FIVE, target: 0,
    layout: 'rings', shape: 'frame', seed: 23017, slack: 4, moves: [8, 15],
  },
  {
    name: 'Colonnade', theme: 'dunes', width: 10, height: 10, colors: FIVE, target: 4,
    layout: 'blobs', shape: 'pillars', seed: 24019, slack: 4, moves: [8, 15],
  },
  {
    name: 'Comb', theme: 'tide', width: 11, height: 9, colors: FIVE, target: 2,
    layout: 'bands', shape: 'teeth', seed: 25031, slack: 4, moves: [8, 16],
    tip: 'Each tooth is a dead end. Clear one completely before you move on.',
  },
  {
    name: 'Lagoon', theme: 'atoll', width: 11, height: 11, colors: SIX, target: 5,
    layout: 'rings', shape: 'atoll', seed: 26041, slack: 4, moves: [8, 15],
  },
  {
    name: 'Sand Timer', theme: 'dunes', width: 10, height: 12, colors: SIX, target: 0,
    layout: 'gradient', shape: 'hourglass', seed: 27043, slack: 4, moves: [8, 16],
  },
  {
    name: 'Four Rooms', theme: 'spectrum', width: 11, height: 11, colors: SIX, target: 2,
    layout: 'blobs', shape: 'rooms', seed: 28051, slack: 4, moves: [9, 17],
    rule: 'Four rooms joined by doorways. The two bottom rooms never touch.',
  },

  // Round 2 - keys and locks on shaped boards.
  {
    name: 'Lock Step', theme: 'forge', width: 10, height: 11, colors: FIVE, target: 3,
    layout: 'patchwork', shape: 'serpentine', seed: 29059, slack: 3, moves: [9, 17],
    specials: { lockGroups: 1, lockClusterSize: 5 },
  },
  {
    name: 'Checkpoint', theme: 'canyon', width: 11, height: 11, colors: SIX, target: 1,
    layout: 'blobs', shape: 'cross', seed: 30071, slack: 3, moves: [9, 17],
    specials: { lockGroups: 1, lockClusterSize: 5 },
  },
  {
    name: 'Strongroom', theme: 'forge', width: 11, height: 10, colors: SIX, target: 4,
    layout: 'quadrants', shape: 'frame', seed: 31079, slack: 3, moves: [10, 18],
    specials: { lockGroups: 2, lockClusterSize: 4 },
  },
  {
    name: 'Cloister', theme: 'dunes', width: 11, height: 11, colors: SIX, target: 0,
    layout: 'patchwork', shape: 'pillars', seed: 32083, slack: 3, moves: [10, 18],
    specials: { lockGroups: 2, lockClusterSize: 5 },
  },
  {
    name: 'Portcullis', theme: 'forge', width: 12, height: 10, colors: SIX, target: 5,
    layout: 'blobs', shape: 'teeth', seed: 33091, slack: 3, moves: [10, 18],
    specials: { lockGroups: 1, lockClusterSize: 6 },
  },
  {
    name: 'Sea Wall', theme: 'atoll', width: 12, height: 12, colors: SIX, target: 2,
    layout: 'gradient', shape: 'atoll', seed: 34099, slack: 3, moves: [9, 17],
    specials: { lockGroups: 1, lockClusterSize: 4 },
  },
  {
    name: 'Narrow Neck', theme: 'dunes', width: 11, height: 12, colors: SIX, target: 3,
    layout: 'blobs', shape: 'hourglass', seed: 35107, slack: 3, moves: [10, 19],
    specials: { lockGroups: 1, lockClusterSize: 4 },
  },
  {
    name: 'Locked Rooms', theme: 'forge', width: 12, height: 11, colors: SIX, target: 1,
    layout: 'rings', shape: 'rooms', seed: 36109, slack: 3, moves: [10, 19],
    specials: { lockGroups: 2, lockClusterSize: 4 },
  },

  // Round 3 - shuffles, then everything at once.
  {
    name: 'Static River', theme: 'signal', width: 10, height: 12, colors: SIX, target: 4,
    layout: 'veins', shape: 'serpentine', seed: 37117, slack: 3, moves: [10, 19],
    specials: { shuffles: 1 },
  },
  {
    name: 'Interchange', theme: 'signal', width: 11, height: 11, colors: SIX, target: 0,
    layout: 'weave', shape: 'cross', seed: 38119, slack: 3, moves: [10, 19],
    specials: { lockGroups: 1, lockClusterSize: 4, shuffles: 1 },
  },
  {
    name: 'Broadcast Ring', theme: 'signal', width: 12, height: 11, colors: SIX, target: 2,
    layout: 'veins', shape: 'frame', seed: 39133, slack: 3, moves: [10, 19],
    specials: { shuffles: 2 },
  },
  {
    name: 'Hall of Mirrors', theme: 'spectrum', width: 12, height: 12, colors: SIX, target: 5,
    layout: 'quadrants', shape: 'pillars', seed: 40151, slack: 3, moves: [11, 20],
    specials: { lockGroups: 2, lockClusterSize: 4, shuffles: 1 },
  },
  {
    name: 'Feedback', theme: 'signal', width: 12, height: 11, colors: SIX, target: 3,
    layout: 'patchwork', shape: 'teeth', seed: 41161, slack: 3, moves: [11, 20],
    specials: { shuffles: 2 },
  },
  {
    name: 'Reef Storm', theme: 'atoll', width: 12, height: 12, colors: SEVEN, target: 6,
    layout: 'blobs', shape: 'atoll', seed: 42179, slack: 3, moves: [10, 19],
    specials: { lockGroups: 1, lockClusterSize: 4, shuffles: 1 },
  },
  {
    name: 'Last Grains', theme: 'dunes', width: 11, height: 12, colors: SIX, target: 1,
    layout: 'veins', shape: 'hourglass', seed: 43189, slack: 3, moves: [10, 19],
    specials: { lockGroups: 1, lockClusterSize: 4, shuffles: 1 },
  },
  {
    name: 'Heart of the House', theme: 'spectrum', width: 12, height: 12, colors: SEVEN, target: 6,
    layout: 'patchwork', shape: 'rooms', seed: 44201, slack: 2, moves: [12, 21],
    specials: { lockGroups: 2, lockClusterSize: 4, shuffles: 2 },
  },
]

/** First id of the Lab: test boards that show each newer mechanic on its own. */
export const LAB_FIRST_ID = 201

/**
 * The Lab: one board per newer tile, rule, shape and layout, plus one with
 * everything at once. It is a preview, not a campaign - it shows in dev builds
 * and when the Testing switch is on. Levels 19-36 that teach these come later.
 */
export const LAB_SPECS: LevelSpec[] = [
  {
    name: 'Blast Radius', theme: 'forge', width: 9, height: 9, colors: FIVE, target: 2,
    layout: 'blobs', shape: 'full', seed: 51013, slack: 3, moves: [7, 14],
    specials: { bombs: 2 },
    rule: 'A bomb takes all eight tiles around it the moment you absorb it, whatever their colour.',
  },
  {
    name: 'Splash', theme: 'spectrum', width: 9, height: 9, colors: FIVE, target: 4,
    layout: 'patchwork', shape: 'full', seed: 52021, slack: 3, moves: [7, 14],
    specials: { paints: 2 },
    rule: 'A paint pot dyes the ordinary tiles around it the colour of its splash when you absorb it.',
  },
  {
    name: 'Cold Snap', theme: 'atoll', width: 9, height: 9, colors: FIVE, target: 0,
    layout: 'blobs', shape: 'full', seed: 53029, slack: 3, moves: [8, 16],
    specials: { ice: 8, iceClusterSize: 4 },
    rule: 'Ice cracks the first time you pick its colour beside it. Pick that colour again and it joins.',
  },
  {
    name: 'Hidden Reserve', theme: 'forge', width: 10, height: 10, colors: SIX, target: 3,
    layout: 'blobs', shape: 'full', seed: 54037, slack: 1, moves: [9, 18],
    specials: { bonuses: 1, bonusBehindLock: true },
    rule: 'The +2 tile adds two turns. The limit counts on them, so open the lock and fetch it early.',
  },
  {
    name: 'Far Pocket', theme: 'tide', width: 11, height: 9, colors: FIVE, target: 1,
    layout: 'bands', shape: 'teeth', seed: 55043, slack: 1, moves: [8, 17],
    specials: { bonuses: 1 },
    tip: 'The +2 sits at the bottom of a tooth. Fetch it before you run short, not after.',
  },
  {
    name: 'Sliding Door', theme: 'canyon', width: 9, height: 9, colors: FIVE, target: 3,
    layout: 'blobs', shape: 'full', seed: 56053, slack: 3, moves: [7, 15],
    specials: { walls: 2, wallLength: 4 },
    rule: 'Stone slabs slide one step after every turn. Nothing joins or passes the tile under a slab.',
  },
  {
    name: 'Landing Zone', theme: 'dunes', width: 10, height: 10, colors: SIX, target: 5,
    layout: 'blobs', shape: 'full', seed: 57059, slack: 2, moves: [5, 14], zone: [3, 3],
    rule: 'Only the marked zone has to end on the target colour. The rest of the board can wait.',
  },
  {
    name: 'Twin Springs', theme: 'reservoir', width: 10, height: 10, colors: SIX, target: 2,
    layout: 'blobs', shape: 'full', seed: 58061, slack: 3, moves: [7, 15], starts: 2,
    rule: 'Two sources. Every pick grows both at once, and they become one flow when they meet.',
  },
  {
    name: 'Coil', theme: 'tide', width: 11, height: 11, colors: FIVE, target: 3,
    layout: 'blobs', shape: 'spiral', seed: 59069, slack: 4, moves: [8, 20],
    tip: 'One corridor winds into the middle. There is no short cut, so make each pick count.',
  },
  {
    name: 'Labyrinth', theme: 'canyon', width: 11, height: 11, colors: FIVE, target: 0,
    layout: 'patchwork', shape: 'maze', seed: 60077, slack: 4, moves: [8, 19],
  },
  {
    name: 'Archipelago', theme: 'atoll', width: 12, height: 12, colors: SIX, target: 4,
    layout: 'blobs', shape: 'islands', seed: 61081, slack: 4, moves: [8, 19],
    tip: 'Islands are joined by one-tile bridges. Crossing means taking the colour on the bridge.',
  },
  {
    name: 'Mirror Lake', theme: 'reservoir', width: 10, height: 10, colors: SIX, target: 1,
    layout: 'blobs', shape: 'full', seed: 62089, slack: 3, moves: [6, 15],
    symmetry: 'mirror', starts: 2,
    tip: 'The board is a mirror image, and so are your two sources.',
  },
  {
    name: 'Kaleidoscope', theme: 'spectrum', width: 11, height: 11, colors: SIX, target: 5,
    layout: 'weave', shape: 'cross', seed: 63097, slack: 3, moves: [8, 18],
    symmetry: 'kaleidoscope',
  },
  {
    name: 'Workshop', theme: 'signal', width: 11, height: 11, colors: SIX, target: 0,
    layout: 'blobs', shape: 'full', seed: 64109, slack: 2, moves: [9, 20],
    specials: { bombs: 1, paints: 1, ice: 4, iceClusterSize: 2, bonuses: 1, walls: 1, wallLength: 3 },
    tip: 'A bit of everything: bomb, paint, ice, a +2 and a sliding slab.',
  },
  {
    name: 'Side Trip', theme: 'dunes', width: 10, height: 10, colors: SIX, target: 2,
    layout: 'blobs', shape: 'full', seed: 65111, slack: 2, moves: [6, 15], zone: [3, 3],
    specials: { bonuses: 1, bonusSkippable: true },
    rule: 'The +2 is optional here. You can win without it, but the third star needs the turns it gives.',
  },
]

// ---------------------------------------------------------------- layout ---

interface Grid {
  width: number
  height: number
  colors: (ColorId | null)[]
  /** Where the flow starts, as `[x, y]` — decided by the shape. */
  origin: [number, number]
  /** Further start tiles, for two-flow levels. */
  extraOrigins?: [number, number][]
}

const STEPS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

export function makeGrid(spec: LevelSpec, seed: number): { grid: Grid; seed: number } {
  const { width, height } = spec
  const colors: (ColorId | null)[] = new Array(width * height).fill(null)
  let s = seed

  const mask = shapeMask(spec.shape, width, height, seed)
  const origin = pickOrigin(mask, width, height, seed, spec.origin ?? 'rim')
  const put = (i: number, c: ColorId) => {
    if (mask[i]) colors[i] = c
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (!mask[i]) continue
      const roll = nextRandom(s)
      s = roll.seed
      const pal = spec.colors
      const random = () => {
        const pick = nextInt(s, pal.length)
        s = pick.seed
        return pal[pick.value]
      }

      switch (spec.layout) {
        case 'blobs': {
          // Copy an already-placed orthogonal neighbour most of the time so the
          // board grows in readable clumps rather than confetti.
          const prev: ColorId[] = []
          if (x > 0 && colors[i - 1] !== null) prev.push(colors[i - 1] as ColorId)
          if (y > 0 && colors[i - width] !== null) prev.push(colors[i - width] as ColorId)
          if (prev.length > 0 && roll.value < 0.55) {
            const pick = nextInt(s, prev.length)
            s = pick.seed
            put(i, prev[pick.value])
          } else {
            put(i, random())
          }
          break
        }
        case 'bands': {
          put(i, roll.value < 0.25 ? random() : pal[(x + y) % pal.length])
          break
        }
        case 'rings': {
          const cx = (width - 1) / 2
          const cy = (height - 1) / 2
          const d = Math.round(Math.max(Math.abs(x - cx), Math.abs(y - cy)))
          put(i, roll.value < 0.3 ? random() : pal[d % pal.length])
          break
        }
        case 'patchwork': {
          const block = ((x / 2) | 0) + ((y / 2) | 0) * 3
          put(i, roll.value < 0.3 ? random() : pal[block % pal.length])
          break
        }
        case 'weave': {
          put(i, roll.value < 0.35 ? random() : pal[(x * 2 + y * 3) % pal.length])
          break
        }
        case 'quadrants': {
          // Each quadrant leans on its own overlapping run of three colours, so
          // different regions of the board demand different picks and the order
          // you tackle them in matters.
          const q = (y < height / 2 ? 0 : 2) + (x < width / 2 ? 0 : 1)
          const start = q * Math.max(1, Math.floor(pal.length / 4))
          const sub = [0, 1, 2].map((k) => pal[(start + k) % pal.length])
          if (roll.value < 0.2) {
            put(i, random())
          } else {
            const pick = nextInt(s, sub.length)
            s = pick.seed
            put(i, sub[pick.value])
          }
          break
        }
        case 'gradient': {
          // One wide band per colour along the diagonal instead of repeating
          // stripes: huge absorptions near the origin, then a long tail.
          const t = (x + y) / (width + height - 2)
          const band = Math.min(pal.length - 1, Math.floor(t * pal.length))
          put(i, roll.value < 0.28 ? random() : pal[band])
          break
        }
        case 'veins': {
          // Base coat only — the threads are traced in a second pass below.
          put(i, random())
          break
        }
      }
    }
  }
  if (spec.layout === 'veins') s = traceVeins(spec, colors, mask, s)
  if (spec.symmetry) applySymmetry(colors, width, height, spec.symmetry)

  const grid: Grid = { width, height, colors, origin }
  if (spec.starts === 2) {
    // The second start mirrors the first on a symmetric board, otherwise it
    // goes as far away as the board allows. It takes the first one's colour.
    const first = originIndex(grid)
    const [ox, oy] = origin
    const mirror =
      spec.symmetry === 'mirror'
        ? oy * width + (width - 1 - ox)
        : spec.symmetry === 'kaleidoscope'
          ? (height - 1 - oy) * width + (width - 1 - ox)
          : undefined
    const second = pickSecondOrigin(mask, width, height, first, mirror)
    colors[second] = colors[first]
    grid.extraOrigins = [[second % width, (second / width) | 0]]
  }
  return { grid, seed: s }
}

/**
 * Paints long snaking single-colour threads over the base coat with random
 * walks. A thread can run right across the board, so one well-timed pick
 * absorbs a huge amount at once — the opposite texture to `blobs`.
 */
function traceVeins(
  spec: LevelSpec,
  colors: (ColorId | null)[],
  mask: boolean[],
  seed: number,
): number {
  const { width, height } = spec
  const playable = mask.filter(Boolean).length
  const length = Math.round(Math.max(width, height) * 1.6)
  const walks = Math.round((playable / length) * 2.2)
  let s = seed

  for (let w = 0; w < walks; w++) {
    let start = nextInt(s, width * height)
    s = start.seed
    let index = start.value
    let guard = 0
    while (!mask[index] && guard++ < width * height) index = (index + 1) % (width * height)
    if (!mask[index]) continue

    const hue = nextInt(s, spec.colors.length)
    s = hue.seed
    const color = spec.colors[hue.value]

    for (let step = 0; step < length; step++) {
      colors[index] = color
      const x = index % width
      const y = (index / width) | 0
      const options: number[] = []
      for (const [dx, dy] of STEPS) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const n = ny * width + nx
        if (mask[n]) options.push(n)
      }
      if (options.length === 0) break
      const pick = nextInt(s, options.length)
      s = pick.seed
      index = options[pick.value]
    }
  }
  return s
}

/** Which tiles a shape keeps. Where the flow starts on it is `pickOrigin`'s job. */
export function shapeMask(shape: Shape, width: number, height: number, seed = 0): boolean[] {
  if (shape === 'spiral' || shape === 'maze' || shape === 'islands') {
    return featureShapeMask(shape, width, height, seed)
  }
  const mask: boolean[] = new Array(width * height).fill(true)
  const set = (x: number, y: number, v: boolean) => {
    if (x >= 0 && y >= 0 && x < width && y < height) mask[y * width + x] = v
  }
  const cx = (width - 1) / 2
  const cy = (height - 1) / 2

  switch (shape) {
    case 'full':
      break
    case 'atoll': {
      // A diamond with its middle punched out: the flow reaches the far side by
      // committing to one arm of the ring and coming round, not straight across.
      const outer = Math.floor((width + height) / 4) + 1
      const inner = Math.max(2, outer - 2)
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const d = Math.abs(x - cx) + Math.abs(y - cy)
          if (d > outer || d < inner) set(x, y, false)
        }
      }
      break
    }
    case 'teeth': {
      // A comb of dead-end fingers along the bottom. Each one has to be entered
      // deliberately and finished, so they punish greedy colour picks.
      const depth = Math.max(2, Math.floor(height / 3))
      for (let x = 2; x < width; x += 3) {
        for (let y = height - depth; y < height; y++) set(x, y, false)
      }
      break
    }
    case 'cross': {
      // Arms a third of the board wide, so the four lobes meet only in the
      // middle and the centre becomes a hub the flow has to pass through.
      const armX = Math.floor(width / 3)
      const armY = Math.floor(height / 3)
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const nearLeft = x < armX
          const nearRight = x >= width - armX
          const nearTop = y < armY
          const nearBottom = y >= height - armY
          if ((nearLeft || nearRight) && (nearTop || nearBottom)) set(x, y, false)
        }
      }
      break
    }
    case 'frame': {
      const inset = 3
      for (let y = inset; y < height - inset; y++) {
        for (let x = inset; x < width - inset; x++) set(x, y, false)
      }
      break
    }
    case 'serpentine': {
      // Two offset walls, each leaving a gap at the opposite end, so the flow
      // has to work right, then back left, then right again. The gaps are real
      // chokepoints: crossing one means owning the colour sitting in it.
      const first = Math.max(2, Math.round(height * 0.35))
      const second = Math.min(height - 3, Math.round(height * 0.72))
      const gap = Math.max(2, Math.round(width * 0.3))
      for (let x = 0; x < width - gap; x++) set(x, first, false)
      for (let x = gap; x < width; x++) set(x, second, false)
      break
    }
    case 'pillars': {
      // A lattice of 2x2 obstacles. Nothing is walled off, but every route
      // between two corners has to weave, which breaks up the big blobs.
      for (let y = 2; y < height - 1; y++) {
        for (let x = 2; x < width - 1; x++) {
          if (x % 4 >= 2 && y % 4 >= 2) set(x, y, false)
        }
      }
      break
    }
    case 'hourglass': {
      // Wedges cut from both sides, deepest at the middle rows, so the board is
      // two bulbs joined by a neck a couple of tiles wide. Everything has to
      // pass through the neck, which makes the order of the two halves matter.
      const mid = (height - 1) / 2
      const neck = Math.max(2, Math.floor(width / 5))
      for (let y = 0; y < height; y++) {
        const closeness = 1 - Math.abs(y - mid) / mid
        const cut = Math.round(closeness * ((width - neck) / 2))
        for (let k = 0; k < cut; k++) {
          set(k, y, false)
          set(width - 1 - k, y, false)
        }
      }
      break
    }
    case 'rooms': {
      // Four rooms split by one-tile walls and joined by two-wide doorways in
      // a U: top-left to top-right, and each top room down to the room below
      // it. The two bottom rooms never touch, so crossing between them means
      // going back up and round.
      const wallX = Math.floor(width / 2)
      const wallY = Math.floor(height / 2)
      for (let y = 0; y < height; y++) set(wallX, y, false)
      for (let x = 0; x < width; x++) set(x, wallY, false)
      const door = (from: number) => [from, from + 1]
      for (const y of door(Math.max(0, Math.floor(wallY / 2) - 1))) set(wallX, y, true)
      for (const x of door(Math.max(0, Math.floor(wallX / 2) - 1))) set(x, wallY, true)
      for (const x of door(wallX + Math.max(1, Math.floor((width - wallX) / 2) - 1))) set(x, wallY, true)
      break
    }
  }
  return mask
}

/**
 * BFS distance from `from` to every tile through `passable`; -1 = unreachable.
 * Manhattan distance is wrong on shaped boards - the atoll's hole and the
 * serpentine's walls make the walk far longer than the crow flies.
 */
export function bfsDistances(width: number, height: number, passable: boolean[], from: number): Int32Array {
  const dist = new Int32Array(width * height).fill(-1)
  const queue = [from]
  dist[from] = 0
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

/** Rim tiles may sit this far inside the outermost eccentricity and still count. */
const RIM_DEPTH = 1

/**
 * Picks where the flow starts: a seeded draw from the board's rim - the tiles
 * furthest from everything else, by walking distance. The origin study
 * (`npm run levels:origins`) showed the start's eccentricity is what sets a
 * level's length, so every shape's natural start (a corner, an arm tip) is
 * already a rim tile; drawing among them adds variety without moving the
 * difficulty. A shape never needs a bay carved for its origin any more - the
 * pick is always a playable tile - and the profiler gate in `isEngaging` still
 * rejects a rim tile that opens with forced moves.
 *
 * The draw uses its own RNG stream so changing the origin rule leaves the
 * colour layout of every level untouched. A spec can opt out with
 * `origin: 'corner'`, which the tutorial levels do so the first boards all
 * start where the how-to-play says.
 */
export function pickOrigin(
  mask: boolean[],
  width: number,
  height: number,
  seed: number,
  mode: 'rim' | 'corner' = 'rim',
): [number, number] {
  if (mode === 'corner') {
    if (!mask[0]) throw new Error('origin "corner" asked for on a shape that cuts off (0,0)')
    return [0, 0]
  }
  const tiles: number[] = []
  mask.forEach((p, i) => p && tiles.push(i))
  const ecc = tiles.map((i) => {
    const d = bfsDistances(width, height, mask, i)
    return Math.max(...tiles.map((t) => d[t]))
  })
  const rimLine = Math.max(...ecc) - RIM_DEPTH
  // A tile with a single way out opens the level with a forced click, so a
  // one-wide tip (the hourglass corner, say) is never a candidate.
  const exits = (i: number) => {
    const x = i % width
    const y = (i / width) | 0
    return STEPS.filter(([dx, dy]) => {
      const nx = x + dx
      const ny = y + dy
      return nx >= 0 && ny >= 0 && nx < width && ny < height && mask[ny * width + nx]
    }).length
  }
  const rim = tiles.filter((i, k) => ecc[k] >= rimLine && exits(i) >= 2)
  const pick = nextInt((seed ^ 0x5eed0b1) >>> 0, rim.length)
  const i = rim[pick.value]
  return [i % width, (i / width) | 0]
}

// -------------------------------------------------------------- specials ---

/** Lock clusters anchor at least this fraction of the origin's reach away. */
const LOCK_FAR = 0.6
/** Keys sit closer than this fraction of the origin's reach. */
const KEY_NEAR = 0.55
/** Anchors tried per lock group before giving up on placing it. */
const ANCHOR_TRIES = 12

export function buildTokens(spec: LevelSpec, grid: Grid, seed: number): { rows: string[]; seed: number } {
  const { width, height } = grid
  const tokens: string[] = grid.colors.map((c) => (c === null ? '.' : String(c)))
  let s = seed
  const plan = spec.specials ?? {}
  const taken = new Set<number>()
  const originAt = originIndex(grid)
  const starts = [originAt, ...(grid.extraOrigins ?? []).map(([x, y]) => y * width + x)]
  const free = (i: number) => grid.colors[i] !== null && !taken.has(i) && !starts.includes(i)

  const playable = grid.colors.map((c) => c !== null)
  const dist = bfsDistances(width, height, playable, originAt)
  const reach = Math.max(...dist)
  /** Walking distance from the origin with every lock placed so far treated as a wall. */
  const openDistances = () =>
    bfsDistances(width, height, playable.map((p, i) => p && !tokens[i].startsWith('L')), originAt)

  // Lock clusters sit away from the origin; their key sits on the near side.
  // Distance alone is not enough on a shaped board - a cluster can sever a ring
  // or a neck - so each key must be reachable with every lock treated as a
  // wall, and a cluster that walls off an earlier group's key is undone.
  const keys: number[] = []
  for (let g = 1; g <= (plan.lockGroups ?? 0); g++) {
    const farLine = Math.round(reach * LOCK_FAR)
    const nearLine = Math.round(reach * KEY_NEAR)
    const anchorPool: number[] = []
    for (let i = 0; i < tokens.length; i++) {
      if (free(i) && dist[i] >= farLine) anchorPool.push(i)
    }

    let placed = false
    for (let attempt = 0; attempt < ANCHOR_TRIES && anchorPool.length > 0 && !placed; attempt++) {
      const pick = nextInt(s, anchorPool.length)
      s = pick.seed
      const anchor = anchorPool.splice(pick.value, 1)[0]

      // Grow a small blob of locks out from the anchor.
      const cluster: number[] = []
      const queue = [anchor]
      while (queue.length > 0 && cluster.length < (plan.lockClusterSize ?? 4)) {
        const i = queue.shift() as number
        if (!free(i)) continue
        taken.add(i)
        cluster.push(i)
        const x = i % width
        const y = (i / width) | 0
        for (const [dx, dy] of STEPS) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
          queue.push(ny * width + nx)
        }
      }
      for (const i of cluster) tokens[i] = `L${grid.colors[i]}:${g}`

      const open = openDistances()
      const keyPool: number[] = []
      for (let i = 0; i < tokens.length; i++) {
        if (free(i) && open[i] > 1 && open[i] < nearLine) keyPool.push(i)
      }
      if (keyPool.length === 0 || keys.some((k) => open[k] < 0)) {
        for (const i of cluster) {
          tokens[i] = String(grid.colors[i])
          taken.delete(i)
        }
        continue
      }
      const kp = nextInt(s, keyPool.length)
      s = kp.seed
      const keyIndex = keyPool[kp.value]
      tokens[keyIndex] = `K${grid.colors[keyIndex]}:${g}`
      taken.add(keyIndex)
      keys.push(keyIndex)
      placed = true
    }
  }

  for (let n = 0; n < (plan.shuffles ?? 0); n++) {
    const pool: number[] = []
    for (let i = 0; i < tokens.length; i++) {
      if (free(i) && dist[i] > 2) pool.push(i)
    }
    if (pool.length === 0) break
    const pick = nextInt(s, pool.length)
    s = pick.seed
    const i = pool[pick.value]
    tokens[i] = `S${grid.colors[i]}`
    taken.add(i)
  }

  s = placeFeatures(tokens, width, height, starts, spec.colors, plan, (plan.lockGroups ?? 0) + 1, s)

  const rows: string[] = []
  for (let y = 0; y < height; y++) {
    rows.push(tokens.slice(y * width, y * width + width).join(' '))
  }
  return { rows, seed: s }
}

// ---------------------------------------------------------------- checks ---

/** Every playable tile must be reachable from the origin, ignoring colours. */
export function isConnected(grid: Grid): boolean {
  const { width, height, colors } = grid
  const seen = new Uint8Array(colors.length)
  const start = originIndex(grid)
  const stack = [start]
  seen[start] = 1
  let count = 1
  while (stack.length > 0) {
    const i = stack.pop() as number
    const x = i % width
    const y = (i / width) | 0
    for (const [dx, dy] of STEPS) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
      const n = ny * width + nx
      if (seen[n] || colors[n] === null) continue
      seen[n] = 1
      count++
      stack.push(n)
    }
  }
  return count === colors.filter((c) => c !== null).length
}

function playableCount(rows: string[]): number {
  return rows.join(' ').split(/\s+/).filter((t) => t !== '.').length
}

// ----------------------------------------------------------------- build ---

/**
 * Is this solution worth playing? Solvable is the floor, not the bar: a board
 * can be perfectly winnable and still open with three forced clicks and a
 * string of two-tile nibbles. Two forced moves is the natural floor (the
 * endgame really does narrow to one colour), so only more than that is a smell.
 */
export function isEngaging(level: LevelDefinition, solution: ColorId[]): boolean {
  const { forced, grind, absorbed, options } = profileSolution(level, solution)
  if (absorbed[0] < 3) return false
  // The first click must be a decision: a start whose neighbours all share one
  // colour is a forced opening, whatever the rest of the level does.
  if (options[0] < 2) return false
  if (forced > 2) return false
  return grind <= Math.max(2, Math.round(solution.length * 0.25))
}

function buildLevel(spec: LevelSpec, id: number): LevelDefinition {
  const seedBudget = 160
  let fallback: LevelDefinition | null = null

  for (let attempt = 0; attempt < seedBudget; attempt++) {
    const seed = spec.seed + attempt * 977
    const built = makeGrid(spec, seed)
    if (!isConnected(built.grid)) continue

    // The target colour must exist in quantity, or the level is dead on
    // arrival the moment the player touches it.
    const targetCells = built.grid.colors.filter((c) => c === spec.target).length
    if (targetCells < 5) continue

    const tokenised = buildTokens(spec, built.grid, built.seed)
    const placed = levelExtras(spec, built.grid, tokenised.rows, tokenised.seed)
    if (!placed) continue
    const { extras, rows } = placed
    const draft: LevelDefinition = {
      id,
      name: spec.name,
      width: spec.width,
      height: spec.height,
      theme: spec.theme,
      colors: spec.colors,
      targetColor: spec.target,
      turnLimit: spec.width * spec.height,
      rows,
      ...(built.grid.origin[0] || built.grid.origin[1] ? { origin: built.grid.origin } : {}),
      ...extras,
      seed: (seed * 31 + 7) >>> 0,
      starScore: [0, 0],
      starTurns: [0, 0],
      hint: hintOf(spec),
    }

    const solution = findSolution(draft, { attempts: 400, seed: draft.seed })
    if (!solution) continue

    const skipped = spec.specials?.bonusSkippable ? skipRoute(draft, solution) : undefined
    if (skipped === null) continue
    const level = finalise(draft, spec, solution, skipped)
    // A bonus tile has to pay for itself: the limit is set on the turns it
    // adds, so it must be taken early enough for both to count.
    const bonus = /(^|\s)T\d/.test(level.rows.join(' '))
    if (bonus && !skipped && turnsNeeded(draft, solution) > solution.length - BONUS_TURNS) continue
    const [lo, hi] = spec.moves
    const rightLength = solution.length >= lo && solution.length <= hi
    if (rightLength && isEngaging(level, solution)) return level
    // Prefer a board that plays well over one that is merely the right length.
    if (!fallback || (isEngaging(level, solution) && !isEngaging(fallback, fallback.solution ?? []))) {
      fallback = level
    }
  }

  if (fallback) {
    console.warn(`level ${id} (${spec.name}): fell back to a board outside the target move range`)
    return fallback
  }
  throw new Error(`level ${id} (${spec.name}): no solvable board found`)
}

type Extras = Pick<LevelDefinition, 'extraOrigins' | 'walls' | 'zone'>

/**
 * The level fields beyond the rows: a second start, moving walls, a target
 * region and an optional bonus beside it (which changes the rows, so they are
 * handed back). Returns null when the spec asks for one that does not fit.
 */
function levelExtras(
  spec: LevelSpec,
  grid: Grid,
  rows: string[],
  seed: number,
): { extras: Extras; rows: string[] } | null {
  const { width, height } = grid
  const tokens = rows.join(' ').split(/\s+/)
  const starts = [originIndex(grid), ...(grid.extraOrigins ?? []).map(([x, y]) => y * width + x)]
  const extras: Extras = {}
  if (grid.extraOrigins) extras.extraOrigins = grid.extraOrigins
  const plan = spec.specials ?? {}
  if (plan.walls) {
    const placed = placeWalls(tokens, width, height, starts, plan.walls, plan.wallLength ?? 4, seed)
    if (placed.walls.length < plan.walls) return null
    extras.walls = placed.walls
  }
  if (spec.zone) {
    const zone = placeZone(tokens, width, height, starts, spec.zone[0], spec.zone[1], spec.target)
    if (!zone) return null
    extras.zone = zone
    if (plan.bonusSkippable) {
      for (let n = 0; n < (plan.bonuses ?? 0); n++) {
        if (placeSideBonus(tokens, width, height, starts, zone, seed + n).index < 0) return null
      }
    }
  }
  const out: string[] = []
  for (let y = 0; y < height; y++) out.push(tokens.slice(y * width, y * width + width).join(' '))
  return { extras, rows: out }
}

/**
 * For an optional bonus: the shortest win found with the bonus tiles made
 * ordinary, checked on the real board to never take one. Returns null when
 * there is no such win, when `solution` does not take the bonus, or when the
 * detour to it does not leave more turns spare than skipping it does.
 */
function skipRoute(draft: LevelDefinition, solution: ColorId[]): ColorId[] | null {
  const plain = { ...draft, rows: draft.rows.map((r) => r.replace(/(^|\s)T(\d)/g, '$1$2')) }
  const skip = findSolution(plain, { attempts: 400, seed: draft.seed ^ 0x5c1b })
  if (!skip) return null
  const bonusTaken = (moves: ColorId[]) => {
    const run = replaySolution(draft, moves)
    if (!run.ok) return null
    return run.finalState.board.tiles.some((t) => t.kind === 'bonus' && t.owned)
  }
  if (bonusTaken(skip) !== false || bonusTaken(solution) !== true) return null
  if (solution.length - BONUS_TURNS >= skip.length) return null
  return skip
}

function hintOf(spec: LevelSpec): LevelHint | undefined {
  if (spec.rule) return { kind: 'rule', text: spec.rule }
  if (spec.tip) return { kind: 'tip', text: spec.tip }
  return undefined
}

function finalise(
  draft: LevelDefinition,
  spec: LevelSpec,
  solution: ColorId[],
  skip?: ColorId[],
): LevelDefinition {
  const base = playableCount(draft.rows) * 10
  let starScore: [number, number] = [Math.round(base * 1.05), Math.round(base * 1.3)]
  let starTurns: [number, number] = [spec.slack >= 2 ? 1 : 0, Math.max(1, spec.slack - 1)]
  let turnLimit = turnsNeeded(draft, solution) + spec.slack

  if (skip) {
    // Optional bonus: the limit is set on the route that skips it, and the
    // third star asks for the spare turns only the detour to it leaves.
    turnLimit = Math.max(turnLimit, skip.length + spec.slack)
    const spare = turnLimit - solution.length + BONUS_TURNS
    starTurns = [Math.min(1, spec.slack), spare]
  } else if (/(^|\s)T\d/.test(draft.rows.join(' '))) {
    // With a bonus tile on the board, the limit stays below the solution's own
    // length, so the same moves without the bonus always run out of turns.
    turnLimit = Math.min(turnLimit, solution.length - 1)
  }

  // A zone level never fills the board, and a second start claims its patch
  // for nothing, so the board-size star scores can be out of reach: cap them
  // at what the reference solution actually scores.
  if (draft.zone || draft.extraOrigins) {
    const score = replaySolution({ ...draft, turnLimit }, solution).finalState.score
    starScore = [Math.min(starScore[0], Math.round(score * 0.85)), Math.min(starScore[1], score)]
  }
  return {
    ...draft,
    turnLimit,
    starScore,
    starTurns,
    solution,
    ...(skip ? { skipSolution: skip } : {}),
  }
}

/**
 * The smallest starting turn count that lets `solution` play out. Without bonus
 * tiles that is its length; each bonus taken early lowers it, because the
 * turns it adds arrive before they are needed.
 */
function turnsNeeded(level: LevelDefinition, solution: ColorId[]): number {
  let state = createGame(level)
  let gained = 0
  let needed = 1
  solution.forEach((color, k) => {
    const result = applyMove(state, color)
    state = result.state
    gained += result.bonusTurns
    // Every move but the winning one has to leave at least one turn standing.
    if (k < solution.length - 1) needed = Math.max(needed, k + 2 - gained)
    else needed = Math.max(needed, k + 1 - (gained - result.bonusTurns))
  })
  return needed
}

// ------------------------------------------------------------------ emit ---

interface Catalogue {
  /** File under src/game the catalogue is written to. */
  file: string
  /** Name of the exported array. */
  name: string
  /** Extra exports appended after the array. */
  footer: string
}

const CLASSIC: Catalogue = {
  file: 'levels.ts',
  name: 'LEVELS',
  footer: `
export const TOTAL_LEVELS = LEVELS.length

export function getLevel(id: number): LevelDefinition | undefined {
  return LEVELS.find((level) => level.id === id)
}
`,
}

const SHAPES: Catalogue = { file: 'shapeLevels.ts', name: 'SHAPE_LEVELS', footer: '' }

const LAB: Catalogue = { file: 'labLevels.ts', name: 'LAB_LEVELS', footer: '' }

function emit(levels: LevelDefinition[], catalogue: Catalogue): string {
  const body = levels
    .map((level) => {
      const rows = level.rows.map((r) => `      '${r}',`).join('\n')
      const hint = level.hint
        ? `\n    hint: { kind: '${level.hint.kind}', text: ${JSON.stringify(level.hint.text)} },`
        : ''
      const origin = level.origin ? `\n    origin: [${level.origin.join(', ')}],` : ''
      const point = ([x, y]: [number, number]) => `[${x}, ${y}]`
      const extraOrigins = level.extraOrigins
        ? `\n    extraOrigins: [${level.extraOrigins.map(point).join(', ')}],`
        : ''
      const walls = level.walls
        ? `\n    walls: [\n${level.walls
            .map((wall) => `      { path: [${wall.path.map(point).join(', ')}] },`)
            .join('\n')}\n    ],`
        : ''
      const zone = level.zone ? `\n    zone: [${level.zone.join(', ')}],` : ''
      return [
        '  {',
        `    id: ${level.id},`,
        `    name: ${JSON.stringify(level.name)},`,
        `    theme: '${level.theme}',`,
        `    width: ${level.width},`,
        `    height: ${level.height},`,
        `    colors: [${level.colors.join(', ')}],`,
        `    targetColor: ${level.targetColor},`,
        `    turnLimit: ${level.turnLimit},`,
        `    seed: ${level.seed},`,
        `    starScore: [${level.starScore.join(', ')}],`,
        `    starTurns: [${level.starTurns.join(', ')}],${hint}`,
        '    rows: [',
        rows,
        `    ],${origin}${extraOrigins}${walls}${zone}`,
        `    solution: [${(level.solution ?? []).join(', ')}],`,
        ...(level.skipSolution ? [`    skipSolution: [${level.skipSolution.join(', ')}],`] : []),
        '  },',
      ].join('\n')
    })
    .join('\n')

  return `/**
 * Chromaflow level catalogue - GENERATED FILE.
 *
 * Produced by \`npm run levels:build\` (scripts/generate-levels.ts). Every level
 * ships with a reference \`solution\` that the engine test-suite replays, so the
 * catalogue is verified solvable on every test run. Prefer editing the specs in
 * the generator over hand-editing this file.
 */
import type { LevelDefinition } from './types.ts'

export const ${catalogue.name}: readonly LevelDefinition[] = [
${body}
]
${catalogue.footer}`
}

const here = dirname(fileURLToPath(import.meta.url))

/** Only writes the catalogue when run directly, so other dev scripts can import
 *  the board builders above without triggering a regeneration. */
function buildCatalogue(specs: LevelSpec[], firstId: number, catalogue: Catalogue): void {
  const levels = specs.map((spec, index) => {
    const level = buildLevel(spec, firstId + index)
    console.log(
      `level ${String(level.id).padStart(3)}  ${level.name.padEnd(20)} ` +
        `${level.width}x${level.height}  solution=${level.solution?.length}  limit=${level.turnLimit}`,
    )
    return level
  })
  writeFileSync(resolve(here, `../src/game/${catalogue.file}`), emit(levels, catalogue), 'utf8')
  console.log(`\nwrote ${levels.length} levels to src/game/${catalogue.file}\n`)
}

const runDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href

/** `classic`, `shapes` or `lab` builds one track; no argument builds them all. */
if (runDirectly) {
  const only = process.argv[2]
  if (!only || only === 'classic') buildCatalogue(SPECS, 1, CLASSIC)
  if (!only || only === 'shapes') buildCatalogue(SHAPE_SPECS, SHAPES_FIRST_ID, SHAPES)
  if (!only || only === 'lab') buildCatalogue(LAB_SPECS, LAB_FIRST_ID, LAB)
}
