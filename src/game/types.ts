/**
 * Chromaflow — core domain types.
 *
 * Everything in `src/game` is pure and framework-free: the React layer only
 * calls into these functions and renders whatever comes back.
 */

import type { ThemeId } from './palette.ts'

/** Index into the active palette. Levels use between 5 and 7 colors. */
export type ColorId = 0 | 1 | 2 | 3 | 4 | 5 | 6

export const ALL_COLOR_IDS: readonly ColorId[] = [0, 1, 2, 3, 4, 5, 6]

export type TileKind =
  /** Ordinary colored tile. */
  | 'normal'
  /** Absorbing it unlocks every lock sharing its group id. */
  | 'key'
  /** Unplayable until its group's key has been absorbed. */
  | 'lock'
  /** Absorbing it re-rolls the colors of the remaining ordinary tiles. */
  | 'shuffle'
  /** Absorbing it also takes all 8 surrounding tiles, whatever their colour. */
  | 'bomb'
  /** Absorbing it dyes its 8 surrounding ordinary tiles its `dye` colour. */
  | 'paint'
  /** Frozen: the first pick of its colour while touching it only cracks it. */
  | 'ice'
  /** Absorbing it grants `BONUS_TURNS` extra turns. */
  | 'bonus'
  /** A hole in the board. Never playable, never counted. */
  | 'void'

export interface Tile {
  kind: TileKind
  color: ColorId
  /** Present on `key` and `lock` tiles; pairs them together. */
  group?: number
  /** `lock` tiles only — true until the matching key is absorbed. */
  locked?: boolean
  /** Whether the tile belongs to the player's flow region. */
  owned: boolean
  /** One-shot tiles (key, shuffle, bomb, paint, bonus) — the effect has fired. */
  triggered?: boolean
  /** `paint` tiles only — the colour it dyes its neighbours. */
  dye?: ColorId
  /** `ice` tiles only — cracked once, so the next pick of its colour takes it. */
  cracked?: boolean
}

/** A block that slides one step along its path after every turn. */
export interface WallState {
  /** Tile indices the wall travels over, in order. */
  path: number[]
  /** Position in `path` the wall sits on now. */
  at: number
  /** Direction of travel along the path. */
  dir: 1 | -1
  /** Loops back to the start instead of bouncing at the ends. */
  loop: boolean
}

export interface BoardState {
  width: number
  height: number
  /** Row-major, length === width * height. */
  tiles: Tile[]
  /** Colour of the whole owned region. */
  ownedColor: ColorId
  /** Key groups collected so far. */
  unlockedGroups: number[]
  /** Index of the tile the flow grows from. */
  origin: number
  /** Every tile the flow starts from — `origin` first, then any extra starts. */
  origins: number[]
  /** Moving walls. The tile under a wall is out of play until it moves on. */
  walls: WallState[]
  /** Target-region levels: only these tiles have to end on the target colour. */
  zone?: number[]
}

export type GameStatus = 'playing' | 'won' | 'lost'

export type LossReason =
  | 'out-of-turns'
  | 'target-exhausted'
  | 'wrong-final-color'

/** Shown above the board. A rule introduces a mechanic; a tip is only advice. */
export interface LevelHint {
  kind: 'rule' | 'tip'
  text: string
}

export interface LevelDefinition {
  id: number
  name: string
  /** Colour theme keyed to the level's name — see `palette.ts`. */
  theme: ThemeId
  width: number
  height: number
  /** Palette subset in play, e.g. `[0,1,2,3,4]`. */
  colors: ColorId[]
  targetColor: ColorId
  turnLimit: number
  /** Row strings of whitespace-separated cell tokens — see `parseBoard`. */
  rows: string[]
  /** Tile the flow grows from, as `[x, y]`. Defaults to the top-left corner. */
  origin?: [number, number]
  /**
   * Further tiles a second flow starts from. Every pick recolours all flows at
   * once and they merge when they touch. Each must share the origin's colour.
   */
  extraOrigins?: [number, number][]
  /** Moving walls: the cells each one slides along, starting on the first. */
  walls?: { path: [number, number][]; loop?: boolean }[]
  /**
   * Target region as `[x, y, width, height]`. When set, only the tiles inside
   * have to end on the target colour; the rest of the board can stay unclaimed.
   */
  zone?: [number, number, number, number]
  /** Seed for the deterministic shuffle-tile RNG. */
  seed: number
  /** Score needed for the 2nd and 3rd star. */
  starScore: [number, number]
  /** Turns that must remain for the 2nd and 3rd star. */
  starTurns: [number, number]
  hint?: LevelHint
  /** Reference solution found by the solver — used by the level validator. */
  solution?: ColorId[]
  /**
   * Levels with an optional bonus tile: a win that never touches it, the proof
   * that it really can be skipped. The turn limit is set on this route.
   */
  skipSolution?: ColorId[]
}

export interface GameState {
  level: LevelDefinition
  board: BoardState
  turnsUsed: number
  turnsLeft: number
  score: number
  /** Number of consecutive turns that absorbed at least `COMBO_MIN_CELLS`. */
  comboStreak: number
  status: GameStatus
  lossReason?: LossReason
  /** Deterministic RNG cursor, advanced by shuffle tiles. */
  rng: number
  /** True once undo has been used on this attempt (blocks the "flawless" badge). */
  usedUndo: boolean
}

export interface MoveResult {
  /** False when the move was rejected; `state` is then returned unchanged. */
  ok: boolean
  state: GameState
  /** Why the move was rejected. */
  rejected?: 'not-playing' | 'same-color' | 'color-not-in-level'
  /** Indices of tiles absorbed by this move. */
  absorbed: number[]
  /** Points added, combo multiplier already applied. */
  gained: number
  multiplier: number
  /** Key groups unlocked by this move. */
  unlocked: number[]
  /** Whether a shuffle tile fired. */
  shuffled: boolean
  /** Ice tiles this move cracked without taking. */
  cracked: number[]
  /** Bomb tiles that went off this move. */
  bombs: number
  /** Tiles a paint tile dyed this move. */
  painted: number[]
  /** Extra turns won from bonus tiles this move. */
  bonusTurns: number
}
