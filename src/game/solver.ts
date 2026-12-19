/**
 * Development-only solvability tools.
 *
 * The shipped catalogue stores a reference solution per level; `replaySolution`
 * verifies it through the real engine (that is what the test-suite and the
 * dev-only `validateLevels` call). `findSolution` is the search used offline by
 * `scripts/generate-levels.ts` to discover those reference solutions and to set
 * each level's turn limit.
 */
import { countUnowned, neighbors, zoneLeft } from './board.ts'
import { BONUS_TURNS, applyMove, createGame } from './engine.ts'
import { nextInt } from './rng.ts'
import type { BoardState, ColorId, GameState, LevelDefinition, MoveResult } from './types.ts'

export interface SolveOptions {
  /** Randomised greedy restarts. */
  attempts?: number
  /** Hard cap on moves per attempt. */
  maxMoves?: number
  seed?: number
}

export interface ReplayResult {
  ok: boolean
  reason?: string
  finalState: GameState
}

/** Replays a stored solution through the engine and reports whether it wins. */
export function replaySolution(level: LevelDefinition, solution?: ColorId[]): ReplayResult {
  let state = createGame(level)
  const moves = solution ?? level.solution ?? []
  if (moves.length === 0) {
    return { ok: false, reason: 'no reference solution recorded', finalState: state }
  }
  if (moves.length > level.turnLimit + BONUS_TURNS * bonusTiles(level)) {
    return {
      ok: false,
      reason: `solution needs ${moves.length} moves but the limit is ${level.turnLimit}`,
      finalState: state,
    }
  }
  for (const [i, color] of moves.entries()) {
    const result = applyMove(state, color)
    if (!result.ok) {
      const why = state.status === 'lost' ? `lost: ${state.lossReason}` : result.rejected
      return { ok: false, reason: `move ${i + 1} rejected (${why})`, finalState: state }
    }
    state = result.state
  }
  if (state.status !== 'won') {
    return {
      ok: false,
      reason: state.status === 'lost' ? `lost: ${state.lossReason}` : 'board left unfinished',
      finalState: state,
    }
  }
  return { ok: true, finalState: state }
}

/**
 * Randomised greedy search with restarts. Any move that would end the level in
 * a loss is discarded outright, which is what keeps the search honest about the
 * "save the target colour for last" rule.
 */
export function findSolution(level: LevelDefinition, options: SolveOptions = {}): ColorId[] | null {
  const attempts = options.attempts ?? 600
  const maxMoves = options.maxMoves ?? level.width * level.height
  let seed = options.seed ?? level.seed ?? 1
  let best: ColorId[] | null = null

  for (let attempt = 0; attempt < attempts; attempt++) {
    // The first attempt is pure greedy; later ones widen the random pick.
    const spread = attempt === 0 ? 1 : 1 + (attempt % 3)
    const run = greedyAttempt(level, maxMoves, seed, spread, best?.length ?? Infinity)
    seed = run.seed
    if (run.moves && (!best || run.moves.length < best.length)) best = run.moves
  }
  return best
}

interface AttemptResult {
  moves: ColorId[] | null
  seed: number
}

function greedyAttempt(
  level: LevelDefinition,
  maxMoves: number,
  seed: number,
  spread: number,
  limit: number,
): AttemptResult {
  let state = createGame(level)
  const moves: ColorId[] = []
  let rng = seed
  const goals = hasGoals(level)
  const waits = (level.walls?.length ?? 0) > 0

  while (state.status === 'playing' && moves.length < maxMoves && moves.length < limit) {
    const candidates: { color: ColorId; gain: number; wins: boolean }[] = []
    const idle: ColorId[] = []
    const before = goals ? goalDistance(state) : 0
    for (const color of level.colors) {
      if (color === state.board.ownedColor) continue
      const result = applyMove(state, color)
      if (!result.ok || result.state.status === 'lost') continue
      const wins = result.state.status === 'won'
      // Recolouring without absorbing anything only changes the owned colour,
      // which the next pick would have done anyway - it is a wasted turn.
      // Cracking ice is progress, though, and so is the winning pick.
      if (!wins && !progressed(result)) {
        idle.push(color)
        continue
      }
      let gain = result.absorbed.length + result.cracked.length
      if (goals) gain += GOAL_WEIGHT * (before - goalDistance(result.state)) + result.bonusTurns
      candidates.push({ color, gain, wins })
    }
    // A moving wall can be the only thing in the way: spend a turn waiting.
    if (candidates.length === 0 && waits && idle.length > 0) {
      const roll = nextInt(rng, idle.length)
      rng = roll.seed
      candidates.push({ color: idle[roll.value], gain: 0, wins: false })
    }
    if (candidates.length === 0) return { moves: null, seed: rng }

    const winner = candidates.find((c) => c.wins)
    let pick: ColorId
    if (winner) {
      pick = winner.color
    } else {
      candidates.sort((a, b) => b.gain - a.gain)
      const pool = candidates.slice(0, Math.min(spread, candidates.length))
      const roll = nextInt(rng, pool.length)
      rng = roll.seed
      pick = pool[roll.value].color
    }

    const applied = applyMove(state, pick)
    state = applied.state
    moves.push(pick)
    if (state.status === 'won') return { moves, seed: rng }
    if (state.status === 'lost') return { moves: null, seed: rng }
    if (countUnowned(state.board) === 0 && !state.board.zone) break
  }
  return { moves: null, seed: rng }
}

/** Whether a move changed anything beyond the flow's colour. */
function progressed(result: MoveResult): boolean {
  return result.absorbed.length > 0 || result.cracked.length > 0
}

/** Bonus tiles on a level's board. */
export function bonusTiles(level: LevelDefinition): number {
  return level.rows.join(' ').split(/\s+/).filter((t) => t.startsWith('T')).length
}

/** Levels where heading somewhere matters more than the size of each bite. */
function hasGoals(level: LevelDefinition): boolean {
  return level.zone !== undefined || bonusTiles(level) > 0
}

/** Each tile closer to a goal is worth this many absorbed tiles to the greedy pick. */
const GOAL_WEIGHT = 3

/**
 * How far the flow still is from what the level asks for: the walk to the
 * nearest unclaimed bonus tile, plus, on target-region levels, the walk to the
 * nearest unfinished zone tile and the number of them left. Locked locks count
 * as walls; colours are ignored.
 */
function goalDistance(state: GameState): number {
  const { board, level } = state
  const bonus: number[] = []
  const zone: number[] = []
  board.tiles.forEach((tile, i) => {
    if (tile.kind === 'bonus' && !tile.owned) bonus.push(i)
  })
  if (board.zone) {
    for (const i of board.zone) {
      const tile = board.tiles[i]
      if (tile.kind !== 'void' && !tile.owned && tile.color !== level.targetColor) zone.push(i)
    }
  }
  let total = 0
  if (bonus.length > 0) total += walk(board, bonus)
  if (board.zone) total += walk(board, zone) + zoneLeft(board, level.targetColor)
  return total
}

/** BFS steps from the flow to the nearest of `targets` (0 when none are left). */
function walk(board: BoardState, targets: number[]): number {
  if (targets.length === 0) return 0
  const wanted = new Set(targets)
  const dist = new Int32Array(board.tiles.length).fill(-1)
  const queue: number[] = []
  board.tiles.forEach((tile, i) => {
    if (tile.owned) {
      dist[i] = 0
      queue.push(i)
    }
  })
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]
    if (wanted.has(i)) return dist[i]
    for (const n of neighbors(board, i)) {
      const tile = board.tiles[n]
      if (dist[n] >= 0 || tile.kind === 'void' || (tile.kind === 'lock' && tile.locked)) continue
      dist[n] = dist[i] + 1
      queue.push(n)
    }
  }
  return board.tiles.length
}

export interface SolutionProfile {
  /** Live options before each move. */
  options: number[]
  /** Tiles absorbed by each move. */
  absorbed: number[]
  /** Moves where only one colour both survived and absorbed anything. */
  forced: number
  /** Moves that absorbed two tiles or fewer. */
  grind: number
}

/**
 * How interesting is this solution to actually play?
 *
 * A move with a single live option is a forced click - the player pays a turn
 * to walk down a corridor - and a move absorbing one or two tiles is a grind.
 * Narrow board entrances produce both, so generation gates on these.
 */
export function profileSolution(level: LevelDefinition, solution: ColorId[]): SolutionProfile {
  let state = createGame(level)
  const options: number[] = []
  const absorbed: number[] = []

  for (const color of solution) {
    let live = 0
    for (const candidate of level.colors) {
      if (candidate === state.board.ownedColor) continue
      const trial = applyMove(state, candidate)
      if (!trial.ok || trial.state.status === 'lost') continue
      if (trial.state.status !== 'won' && !progressed(trial)) continue
      live++
    }
    options.push(live)
    const result = applyMove(state, color)
    absorbed.push(result.absorbed.length)
    state = result.state
  }

  return {
    options,
    absorbed,
    forced: options.filter((n) => n <= 1).length,
    grind: absorbed.filter((n) => n <= 2).length,
  }
}

export interface LevelReport {
  id: number
  name: string
  ok: boolean
  reason?: string
  moves: number
  turnLimit: number
}

/** Dev-only: replays every stored solution and reports the results. */
export function validateLevels(levels: readonly LevelDefinition[]): LevelReport[] {
  return levels.map((level) => {
    const result = replaySolution(level)
    return {
      id: level.id,
      name: level.name,
      ok: result.ok,
      reason: result.reason,
      moves: level.solution?.length ?? 0,
      turnLimit: level.turnLimit,
    }
  })
}
