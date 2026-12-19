import { describe, expect, it } from 'vitest'
import { LEVELS, TOTAL_LEVELS } from '../levels.ts'
import { SHAPE_LEVELS } from '../shapeLevels.ts'
import { LAB_LEVELS } from '../labLevels.ts'
import { ALL_LEVELS, CAMPAIGN_LEVELS, levelLabel, nextLevelId, visibleTracks } from '../catalogue.ts'
import { BONUS_TURNS, computeStars, createGame } from '../engine.ts'
import { countAvailableColor, countUnowned, zoneLeft } from '../board.ts'
import { bonusTiles, replaySolution } from '../solver.ts'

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
      if (level.zone) expect(zoneLeft(replay.finalState.board, level.targetColor)).toBe(0)
      else expect(countUnowned(replay.finalState.board)).toBe(0)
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
      // Bonus tiles add turns along the way, so the limit can sit below the solution.
      const bonus = BONUS_TURNS * bonusTiles(level)
      expect(level.solution?.length ?? Infinity).toBeLessThanOrEqual(level.turnLimit + bonus)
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

describe('lab track', () => {
  const text = (id: number) => LAB_LEVELS[id - 201].rows.join(' ')

  it('ships fifteen preview levels numbered 201..215, outside the campaign', () => {
    expect(LAB_LEVELS.map((l) => l.id)).toEqual(Array.from({ length: 15 }, (_, i) => i + 201))
    expect(CAMPAIGN_LEVELS.some((l) => l.id > 200)).toBe(false)
    expect(levelLabel(203)).toBe('Lab 3')
  })

  it('shows only in dev builds or with the Testing switch on', () => {
    expect(visibleTracks(false, false).map((t) => t.id)).toEqual(['classic', 'shapes'])
    expect(visibleTracks(true, false).map((t) => t.id)).toEqual(['classic', 'shapes', 'lab'])
    expect(visibleTracks(false, true).map((t) => t.id)).toContain('lab')
  })

  it('puts each mechanic on its own board', () => {
    expect(text(201)).toMatch(/(^|\s)B\d/)
    expect(text(202)).toMatch(/(^|\s)P\d:\d/)
    expect(text(203)).toMatch(/(^|\s)I\d/)
    expect(text(204)).toMatch(/(^|\s)T\d/)
    expect(text(204)).toMatch(/(^|\s)L\d:1/)
    expect(text(205)).toMatch(/(^|\s)T\d/)
    expect(LAB_LEVELS[5].walls?.length).toBe(2)
    expect(LAB_LEVELS[6].zone).toBeDefined()
    expect(LAB_LEVELS[7].extraOrigins).toHaveLength(1)
    for (const id of [209, 210, 211, 213]) expect(text(id)).toMatch(/(^|\s)\.(\s|$)/)
  })

  it('mirrors the colour layout on the symmetric boards', () => {
    const mirror = LAB_LEVELS[11]
    for (const row of mirror.rows) {
      const cells = row.split(/\s+/).map((c) => c.replace(/\D/g, '')[0] ?? '.')
      expect(cells).toEqual(cells.slice().reverse())
    }
    const kaleido = LAB_LEVELS[12]
    const top = kaleido.rows.map((r) => r.split(/\s+/).map((c) => (c === '.' ? '.' : c.replace(/\D/g, '')[0])))
    expect(top).toEqual(top.slice().reverse())
  })

  it('sets every required bonus so the bonus has to be taken', () => {
    for (const level of LAB_LEVELS.filter((l) => bonusTiles(l) > 0 && !l.skipSolution)) {
      // The same solution with the bonus tile made ordinary runs out of turns.
      const plain = { ...level, rows: level.rows.map((r) => r.replace(/(^|\s)T(\d)/g, '$1$2')) }
      const replay = replaySolution(plain)
      expect(replay.ok).toBe(false)
      expect(replay.reason).toMatch(/out-of-turns|needs/)
    }
  })

  it('lets an optional bonus be skipped, at the cost of the third star', () => {
    const optional = LAB_LEVELS.filter((l) => l.skipSolution)
    expect(optional.map((l) => l.name)).toEqual(['Side Trip'])
    for (const level of optional) {
      expect(level.zone).toBeDefined()
      const taken = replaySolution(level)
      expect(taken.finalState.board.tiles.some((t) => t.kind === 'bonus' && t.owned)).toBe(true)
      expect(computeStars(taken.finalState)).toBe(3)

      const skipped = replaySolution(level, level.skipSolution)
      expect(skipped.reason ?? 'ok').toBe('ok')
      expect(skipped.finalState.board.tiles.some((t) => t.kind === 'bonus' && t.owned)).toBe(false)
      expect(computeStars(skipped.finalState)).toBeLessThan(3)
    }
  })

  it('keeps every star reachable on the reference solution', () => {
    for (const level of LAB_LEVELS) expect(computeStars(replaySolution(level).finalState)).toBe(3)
  })
})
