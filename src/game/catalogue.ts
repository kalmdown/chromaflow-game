/**
 * The level tracks the player can choose between.
 *
 * Classic is the 18-level campaign of full square boards; Shapes is a second
 * run of shaped boards. Level ids are unique across tracks (Shapes starts at
 * 101, the Lab at 201), so a save keys every record on its id exactly as before.
 */
import { LEVELS } from './levels.ts'
import { SHAPE_LEVELS } from './shapeLevels.ts'
import { LAB_LEVELS } from './labLevels.ts'
import type { LevelDefinition } from './types.ts'

export type TrackId = 'classic' | 'shapes' | 'lab'

export interface Track {
  id: TrackId
  name: string
  levels: readonly LevelDefinition[]
  /** Id of the track's first level, always open. */
  firstId: number
  /**
   * A preview of mechanics still to get their own levels: every level is open,
   * and it only shows in dev builds or with the Testing switch on.
   */
  preview?: boolean
}

export const TRACKS: readonly Track[] = [
  { id: 'classic', name: 'Classic', levels: LEVELS, firstId: LEVELS[0].id },
  { id: 'shapes', name: 'Shapes', levels: SHAPE_LEVELS, firstId: SHAPE_LEVELS[0].id },
  { id: 'lab', name: 'Lab', levels: LAB_LEVELS, firstId: LAB_LEVELS[0].id, preview: true },
]

/** The tracks to list: the Lab joins in dev builds and when testing. */
export function visibleTracks(testing: boolean, dev = import.meta.env.DEV): readonly Track[] {
  return TRACKS.filter((track) => !track.preview || testing || dev)
}

/** Levels that count toward the player's progress — the Lab is only a preview. */
export const CAMPAIGN_LEVELS: readonly LevelDefinition[] = TRACKS.filter((t) => !t.preview).flatMap(
  (track) => track.levels,
)

export const ALL_LEVELS: readonly LevelDefinition[] = TRACKS.flatMap((track) => track.levels)

export function findLevel(id: number): LevelDefinition | undefined {
  return ALL_LEVELS.find((level) => level.id === id)
}

export function trackOf(id: number): Track {
  return TRACKS.find((track) => track.levels.some((level) => level.id === id)) ?? TRACKS[0]
}

/** A level's 1-based position within its own track — what the player sees. */
export function levelNumber(id: number): number {
  const track = trackOf(id)
  return track.levels.findIndex((level) => level.id === id) + 1
}

/** "Level 9" in Classic, "Shapes 3" in Shapes, "Lab 2" in the Lab. */
export function levelLabel(id: number): string {
  const track = trackOf(id)
  return `${track.id === 'classic' ? 'Level' : track.name} ${levelNumber(id)}`
}

/** The next level in the same track, if there is one. */
export function nextLevelId(id: number): number | undefined {
  const { levels } = trackOf(id)
  const index = levels.findIndex((level) => level.id === id)
  return levels[index + 1]?.id
}
