import { describe, expect, it } from 'vitest'
import { BONUS_TURNS, applyMove, createGame } from '../engine.ts'
import { coveredTiles, zoneLeft } from '../board.ts'
import type { ColorId, GameState, LevelDefinition } from '../types.ts'

function level(rows: string[], overrides: Partial<LevelDefinition> = {}): LevelDefinition {
  const width = rows[0].trim().split(/\s+/).length
  return {
    id: 999,
    name: 'test',
    theme: 'spectrum',
    width,
    height: rows.length,
    colors: [0, 1, 2, 3, 4],
    targetColor: 1,
    turnLimit: 10,
    rows,
    seed: 12345,
    starScore: [0, 0],
    starTurns: [0, 0],
    ...overrides,
  }
}

function move(state: GameState, color: ColorId) {
  const result = applyMove(state, color)
  expect(result.ok).toBe(true)
  return result
}

describe('bomb tiles', () => {
  it('take all 8 surrounding tiles, whatever their colour', () => {
    const game = createGame(level(['0 1 2 3', 'B1 3 4 2', '2 3 4 4']))
    const result = move(game, 1)
    expect(result.bombs).toBe(1)
    // The ring of (0,1): (0,0) (1,0) (1,1) (0,2) (1,2).
    for (const i of [1, 4, 5, 8, 9]) expect(result.state.board.tiles[i].owned).toBe(true)
    for (const i of [5, 8, 9]) expect(result.state.board.tiles[i].color).toBe(1)
    expect(result.state.board.tiles[2].owned).toBe(false)
  })

  it('leave locked locks alone', () => {
    const game = createGame(level(['0 B1 L2:1', '3 3 3']))
    const result = move(game, 1)
    expect(result.state.board.tiles[2].owned).toBe(false)
    expect(result.state.board.tiles[5].owned).toBe(true)
  })
})

describe('paint tiles', () => {
  it('dye the ordinary tiles around them', () => {
    const game = createGame(level(['0 P1:2 3', '2 3 3', '4 4 4'], { targetColor: 4 }))
    const result = move(game, 1)
    expect(result.painted.sort((a, b) => a - b)).toEqual([2, 4, 5])
    expect(result.state.board.tiles[2].color).toBe(2)
    // One pick of the dye now takes the whole splash.
    const next = move(result.state, 2)
    for (const i of [2, 3, 4, 5]) expect(next.state.board.tiles[i].owned).toBe(true)
  })

  it('in the flow colour join at once', () => {
    const game = createGame(level(['0 P1:1 3', '4 3 3']))
    const result = move(game, 1)
    for (const i of [2, 3, 4, 5]) expect(result.state.board.tiles[i].owned).toBe(true)
    expect(result.state.status).toBe('won')
  })
})

describe('ice tiles', () => {
  it('crack on the first pick of their colour and join on the next', () => {
    const game = createGame(level(['0 I1 1']))
    const first = move(game, 1)
    expect(first.cracked).toEqual([1])
    expect(first.absorbed).toEqual([])
    expect(first.state.board.tiles[1].owned).toBe(false)

    const second = move(move(first.state, 2).state, 1)
    expect(second.absorbed.sort()).toEqual([1, 2])
    expect(second.state.status).toBe('won')
  })

  it('do not crack when the flow is not touching them', () => {
    const game = createGame(level(['0 2 I1']))
    expect(move(game, 1).cracked).toEqual([])
  })

  it('count as target tiles still to come', () => {
    const game = createGame(level(['0 1 I1', '2 2 2']))
    // Taking the ordinary target tile leaves the frozen one in reserve.
    expect(move(game, 1).state.status).toBe('playing')
  })
})

describe('bonus tiles', () => {
  it('add turns only when absorbed', () => {
    const game = createGame(level(['0 T2 3', '3 3 2'], { turnLimit: 3, targetColor: 2 }))
    const skipped = move(game, 3)
    expect(skipped.bonusTurns).toBe(0)
    expect(skipped.state.turnsLeft).toBe(2)
    const taken = move(game, 2)
    expect(taken.bonusTurns).toBe(BONUS_TURNS)
    expect(taken.state.turnsLeft).toBe(3 - 1 + BONUS_TURNS)
  })
})

describe('moving walls', () => {
  const walled = level(['0 1 1'], { walls: [{ path: [[1, 0], [2, 0]] }] })

  it('block the tile they sit on and slide one step a turn', () => {
    const game = createGame(walled)
    expect([...coveredTiles(game.board)]).toEqual([1])
    const result = move(game, 2)
    expect(result.state.board.walls[0].at).toBe(1)
    expect([...coveredTiles(result.state.board)]).toEqual([2])
  })

  it('let an uncovered tile of the flow colour join as the wall moves off', () => {
    const game = createGame(
      level(['0 1 1', '2 2 2'], { targetColor: 2, walls: [{ path: [[1, 0], [1, 1]] }] }),
    )
    const result = move(game, 1)
    expect(result.absorbed.sort()).toEqual([1, 2])
    // Next turn the wall sits on (1,1); it slides back off and that tile joins too.
    const next = move(result.state, 2)
    expect(next.state.board.tiles[4].owned).toBe(true)
    expect(next.state.status).toBe('won')
  })

  it('stop the flow passing through', () => {
    const game = createGame(level(['0 1 1 1'], { walls: [{ path: [[1, 0], [1, 0]] }] }))
    const result = move(game, 1)
    expect(result.absorbed).toEqual([])
  })
})

describe('target regions', () => {
  it('win once the zone is the target colour, whatever the rest of the board is', () => {
    const game = createGame(level(['0 1 2', '3 4 3'], { zone: [0, 0, 2, 1] }))
    expect(zoneLeft(game.board, 1)).toBe(1)
    expect(move(game, 1).state.status).toBe('won')
  })

  it('need the flow itself to finish on the target when it owns zone tiles', () => {
    const game = createGame(level(['0 2 2', '3 4 3'], { zone: [0, 0, 2, 1] }))
    const owned = move(game, 2)
    expect(owned.state.status).toBe('playing')
    expect(move(owned.state, 1).state.status).toBe('won')
  })
})

describe('two starting points', () => {
  it('grow both flows with every pick and merge them', () => {
    const game = createGame(level(['0 1 2 0', '3 3 3 3'], { extraOrigins: [[3, 0]] }))
    expect(game.board.tiles[3].owned).toBe(true)
    const result = move(game, 1)
    expect(result.state.board.tiles[3].color).toBe(1)
    expect(result.state.board.tiles[1].owned).toBe(true)
  })

  it('require every start to share a colour', () => {
    expect(() => createGame(level(['0 1 2'], { extraOrigins: [[2, 0]] }))).toThrow(/share/)
  })
})
