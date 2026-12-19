import { describe, expect, it } from 'vitest'
import { LEVELS, TOTAL_LEVELS } from '../levels.ts'
import { SHAPE_LEVELS } from '../shapeLevels.ts'
import { ALL_LEVELS, levelLabel, nextLevelId } from '../catalogue.ts'
import { createGame } from '../engine.ts'
import { countAvailableColor, countUnowned } from '../board.ts'
import { replaySolution } from '../solver.ts'

describe('level catalogue', () => {
  it('ships eighteen levels numbered 1..18', () => {
    expect(TOTAL_LEVELS).toBe(18)
    expect(LEVELS.map((l) => l.id)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1))
  })

  it.each(ALL_LEVELS.map((level) => [level.id, level.name, level] as const))(
    'level %i (%s) loads and is solvable within its turn limit',
    (_id, _name, level) => {
      const game = createGame(level)
      expect(game.status).toBe('playing')
      expect(game.board.tiles.length).toBe(level.width * level.height)
      expect(countUnowned(game.board)).toBeGreaterThan(0)
      // The target colour has to be reachable from the very first turn.
      expect(countAvailableColor(game.board, level.targetColor)).toBeGreaterThan(0)

      const replay = replaySolution(level)
      expect(replay.reason ?? 'ok').toBe('ok')
      expect(replay.ok).toBe(true)
      expect(replay.finalState.status).toBe('won')
      expect(replay.finalState.board.ownedColor).toBe(level.targetColor)
      expect(countUnowned(replay.finalState.board)).toBe(0)
    },
  )

  it('keeps every Classic board a full square, never smaller than the one before', () => {
    for (const level of LEVELS) {
      expect(level.width).toBe(level.height)
      expect(level.rows.join(' ')).not.toMatch(/(^|\s)\.(\s|$)/)
    }
    // Iron Gate (11) steps back to 9×9 to teach locks on a small board.
    for (let id = 2; id <= 10; id++) expect(LEVELS[id - 1].width).toBeGreaterThanOrEqual(LEVELS[id - 2].width)
    for (let id = 12; id <= 18; id++) expect(LEVELS[id - 1].width).toBeGreaterThanOrEqual(LEVELS[id - 2].width)
  })

  it('introduces mechanics in the documented order', () => {
    const kinds = (id: number) => LEVELS[id - 1].rows.join(' ')
    // Keys and locks first appear at 11, shuffles at 15.
    for (let id = 1; id <= 10; id++) expect(kinds(id)).not.toMatch(/[KL]\d:/)
    for (let id = 1; id <= 14; id++) expect(kinds(id)).not.toMatch(/S\d/)
    expect(kinds(11)).toMatch(/K\d:/)
    expect(kinds(15)).toMatch(/S\d/)
  })

  it('keeps turn limits above the reference solution length', () => {
    for (const level of ALL_LEVELS) {
      expect(level.solution?.length ?? Infinity).toBeLessThanOrEqual(level.turnLimit)
      expect(level.colors.length).toBeGreaterThanOrEqual(5)
      expect(level.colors.length).toBeLessThanOrEqual(7)
      expect(level.colors).toContain(level.targetColor)
    }
  })
})

describe('shapes track', () => {
  it('ships twenty-four levels numbered 101..124', () => {
    expect(SHAPE_LEVELS.map((l) => l.id)).toEqual(Array.from({ length: 24 }, (_, i) => i + 101))
  })

  it('puts holes in every board', () => {
    for (const level of SHAPE_LEVELS) expect(level.rows.join(' ')).toMatch(/(^|\s)\.(\s|$)/)
  })

  it('brings in keys in round two and shuffles in round three', () => {
    const text = (id: number) => SHAPE_LEVELS[id - 101].rows.join(' ')
    for (let id = 101; id <= 108; id++) expect(text(id)).not.toMatch(/[KLS]\d/)
    for (let id = 109; id <= 116; id++) expect(text(id)).toMatch(/K\d:/)
    for (let id = 117; id <= 124; id++) expect(text(id)).toMatch(/S\d/)
  })

  it('numbers and chains levels within their own track', () => {
    expect(levelLabel(9)).toBe('Level 9')
    expect(levelLabel(103)).toBe('Shapes 3')
    expect(nextLevelId(17)).toBe(18)
    expect(nextLevelId(18)).toBeUndefined()
    expect(nextLevelId(123)).toBe(124)
    expect(nextLevelId(124)).toBeUndefined()
  })
})
