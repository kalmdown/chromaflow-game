import { Modal } from './Modal.tsx'
import { BombMark, IceMark, KeyMark, LockMark, PaintMark, ShuffleMark, SlabArrow } from './Board.tsx'
import { textureOf, tileStyle } from './tileStyle.ts'
import { ColorGlyph } from './Glyph.tsx'
import { paletteEntry } from '../game/palette.ts'
import type { ColorId } from '../game/types.ts'

/** A real board tile at legend size — same classes, so it can never drift. */
function LegendTile({
  color,
  owned = false,
  origin = false,
}: {
  color: ColorId
  owned?: boolean
  origin?: boolean
}) {
  const entry = paletteEntry(color)
  const classes = ['tile', 'legend-tile']
  if (owned) classes.push('is-owned')
  if (origin) classes.push('is-origin')

  return (
    <span
      className={classes.join(' ')}
      style={tileStyle(entry)}
      data-texture={textureOf(entry, 'both')}
      aria-hidden="true"
    >
      <span className="tile__glyph">
        <ColorGlyph color={color} />
      </span>
    </span>
  )
}

export function HowToPlay({ onClose }: { onClose: () => void }) {
  return (
    <Modal
      title="How to play"
      onClose={onClose}
      footer={
        <button type="button" className="button button--primary" onClick={onClose}>
          Got it
        </button>
      }
    >
      <ol className="rules">
        <li>
          <strong>Grow your flow.</strong> You start owning one tile on the edge of the board — the
          one with the white ring. Pick a colour and
          your whole region turns that colour, swallowing every tile of that colour touching it.
          Tiles connect <em>up, down, left and right only</em> — never diagonally. Tapping a tile
          on the board is a shortcut for picking its colour.
        </li>
        <li>
          <strong>Absorb the whole board before your turns run out.</strong> The turn counter drops
          by one each time you pick a new colour.
        </li>
        <li>
          <strong>Finish on the target colour.</strong> The target is shown at the top of every
          level. You only win if the board is full <em>and</em> your flow's final colour is the
          target.
        </li>
        <li className="rules__warn">
          <strong>Keep one target tile in reserve.</strong> If you absorb the last unclaimed tiles
          of the target colour while other tiles are still out there, you lose on the spot — there
          is no longer any way to finish on the target.
        </li>
        <li>
          <strong>Combos.</strong> Every absorbed tile is worth 10 points. Absorb four or more
          tiles in a row across consecutive turns and the multiplier climbs 1.25× → 1.5× → 2×. One
          small turn resets it.
        </li>
      </ol>

      <h3 className="rules__subhead">Reading the board</h3>
      <ul className="specials">
        <li>
          <LegendTile color={3} owned origin />
          <span>
            <strong>Your source.</strong> The white ring marks the tile your flow grows from. It
            sits somewhere on the board's edge, it is yours from the start and it stays yours all
            level — the ring is just a landmark, it has no other effect.
          </span>
        </li>
        <li>
          <LegendTile color={3} owned />
          <span>
            <strong>Your flow.</strong> Tiles you have absorbed glow brighter and carry a white
            outline. They always share one colour, and they always move as one piece.
          </span>
        </li>
        <li>
          <LegendTile color={1} />
          <span>
            <strong>Unclaimed.</strong> Flat, unoutlined tiles are still up for grabs. Tap one to
            play its colour.
          </span>
        </li>
      </ul>

      <h3 className="rules__subhead">Special tiles</h3>
      <ul className="specials">
        <li>
          <span className="specials__mark specials__mark--key">
            <KeyMark size={18} />
          </span>
          <span>
            <strong>Key.</strong> Absorb it like any other tile of its colour. It opens every lock
            carrying the same number.
          </span>
        </li>
        <li>
          <span className="specials__mark specials__mark--lock">
            <LockMark size={18} />
          </span>
          <span>
            <strong>Lock.</strong> Grey and unplayable until its key is collected. Locked tiles
            cannot be absorbed, and they do not count as target-colour tiles while locked. Once
            unlocked, it is an ordinary tile.
          </span>
        </li>
        <li>
          <span className="specials__mark specials__mark--shuffle">
            <ShuffleMark size={18} />
          </span>
          <span>
            <strong>Shuffle.</strong> Absorbs normally, then instantly re-deals the colours of every
            remaining ordinary tile. Positions, keys, locks and your own region stay put.
          </span>
        </li>
        <li>
          <span className="specials__mark specials__mark--bomb">
            <BombMark size={18} />
          </span>
          <span>
            <strong>Bomb.</strong> Absorb it and it also takes all eight tiles around it, whatever
            their colour. Locks and sliding slabs hold.
          </span>
        </li>
        <li>
          <span className="specials__mark specials__mark--paint">
            <PaintMark size={18} />
          </span>
          <span>
            <strong>Paint.</strong> Absorb it and the ordinary tiles around it take the colour on
            its splash, shown in its corner.
          </span>
        </li>
        <li>
          <span className="specials__mark specials__mark--ice">
            <IceMark size={20} />
          </span>
          <span>
            <strong>Ice.</strong> The first time you pick its colour while touching it, it only
            cracks. Pick that colour again and it joins.
          </span>
        </li>
        <li>
          <span className="specials__mark specials__mark--bonus">+2</span>
          <span>
            <strong>Bonus.</strong> Absorb it for two extra turns. Usually the turn limit counts on
            them, so fetch it early. Where a level says it is optional, you can win without it, but
            the third star needs the turns it gives.
          </span>
        </li>
        <li>
          <span className="specials__mark specials__mark--slab">
            <SlabArrow size={18} />
          </span>
          <span>
            <strong>Sliding slab.</strong> Moves one step after every turn, the way its arrow
            points. The tile under it cannot join and your flow cannot pass through it.
          </span>
        </li>
        <li>
          <span className="specials__mark specials__mark--zone" />
          <span>
            <strong>Target zone.</strong> On levels with a dashed zone, only the zone has to end on
            the target colour. The rest of the board does not matter.
          </span>
        </li>
        <li>
          <LegendTile color={3} owned origin />
          <span>
            <strong>Two sources.</strong> Some levels start you in two places. Every pick grows
            both, and they become one flow when they meet.
          </span>
        </li>
      </ul>

      <h3 className="rules__subhead">Controls</h3>
      <ul className="keys">
        <li>
          <kbd>1</kbd>–<kbd>7</kbd> or a tap on the board picks a colour
        </li>
        <li>
          <kbd>Z</kbd> or <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo
        </li>
        <li>
          <kbd>R</kbd> restart the level
        </li>
        <li>
          <kbd>Esc</kbd> close a dialog
        </li>
      </ul>
    </Modal>
  )
}
