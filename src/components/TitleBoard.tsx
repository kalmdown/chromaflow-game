import { useEffect, useState } from 'react'
import { PALETTE } from '../game/palette.ts'
import { nextInt } from '../game/rng.ts'
import { tileStyle } from './tileStyle.ts'

const SIZE = 7
const COLORS = 5
const STEP_MS = 650
const HOLD_MS = 1800
/** How far a reduced-motion frame is played in: a flood caught mid-spread. */
const STILL_STEPS = 4

interface Demo {
  seed: number
  colors: number[]
  owned: boolean[]
  /** Tiles absorbed by the latest step; they get the board's pop animation. */
  fresh: number[]
}

function neighbours(index: number): number[] {
  const x = index % SIZE
  const y = Math.floor(index / SIZE)
  const out: number[] = []
  if (x > 0) out.push(index - 1)
  if (x < SIZE - 1) out.push(index + 1)
  if (y > 0) out.push(index - SIZE)
  if (y < SIZE - 1) out.push(index + SIZE)
  return out
}

/** Grows the owned region over every connected tile of `color`. */
function absorb(colors: number[], owned: boolean[], color: number): number[] {
  const added: number[] = []
  const queue = owned.flatMap((own, i) => (own ? [i] : []))
  while (queue.length > 0) {
    for (const n of neighbours(queue.pop()!)) {
      if (owned[n] || colors[n] !== color) continue
      owned[n] = true
      added.push(n)
      queue.push(n)
    }
  }
  return added
}

function freshDemo(seed: number): Demo {
  let s = seed
  const colors = Array.from({ length: SIZE * SIZE }, () => {
    const r = nextInt(s, COLORS)
    s = r.seed
    return r.value
  })
  const owned = colors.map((_, i) => i === 0)
  absorb(colors, owned, colors[0])
  return { seed, colors, owned, fresh: [] }
}

/** Plays the colour that swallows the most tiles, the way a greedy player would. */
function step(demo: Demo): Demo {
  const current = demo.colors[0]
  let best = { color: current, added: [] as number[], owned: demo.owned }
  for (let color = 0; color < COLORS; color++) {
    if (color === current) continue
    const owned = [...demo.owned]
    const added = absorb(demo.colors, owned, color)
    if (added.length > best.added.length) best = { color, added, owned }
  }
  const colors = demo.colors.map((c, i) => (best.owned[i] ? best.color : c))
  return { ...demo, colors, owned: best.owned, fresh: best.added }
}

const isFlooded = (demo: Demo) => demo.owned.every(Boolean)

/** The title card's picture: a small board flooding itself from the corner, on a loop. */
export function TitleBoard({ reducedMotion }: { reducedMotion: boolean }) {
  const [demo, setDemo] = useState(() => freshDemo(7))

  useEffect(() => {
    if (reducedMotion) return
    const timer = setTimeout(
      () => setDemo((d) => (isFlooded(d) ? freshDemo(d.seed + 1) : step(d))),
      isFlooded(demo) ? HOLD_MS : STEP_MS,
    )
    return () => clearTimeout(timer)
  }, [demo, reducedMotion])

  let shown = demo
  if (reducedMotion) {
    shown = freshDemo(demo.seed)
    for (let i = 0; i < STILL_STEPS; i++) shown = step(shown)
    shown = { ...shown, fresh: [] }
  }

  const fresh = new Set(shown.fresh)
  return (
    <div className="title-board" aria-hidden="true">
      {shown.colors.map((color, i) => {
        const classes = ['tile']
        if (shown.owned[i]) classes.push('is-owned')
        if (fresh.has(i)) classes.push('is-fresh')
        if (i === 0) classes.push('is-origin')
        return <div key={i} className={classes.join(' ')} style={tileStyle(PALETTE[color])} />
      })}
    </div>
  )
}
