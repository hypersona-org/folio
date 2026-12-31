interface Size { width: number, height: number }
type Spot = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

/** How far the card stays from what was pressed, and from the edges of the window. */
const GAP = 8
const EDGE = 12

/**
 * Where a card stands so that what was pressed stays in sight: to its right, else to its left, else under or over it.
 * Always whole in the window where it fits, and in the middle when nothing was pressed.
 */
export function beside(spot: Spot | undefined, card: Size, room: Size): { left: number, top: number } {
  const within = (value: number, size: number, all: number) => Math.round(Math.max(EDGE, Math.min(value, all - size - EDGE)))
  if (spot === undefined) return { left: within((room.width - card.width) / 2, card.width, room.width), top: within((room.height - card.height) / 2, card.height, room.height) }
  const right = spot.right + GAP
  const left = spot.left - GAP - card.width
  if (right + card.width + EDGE <= room.width) return { left: right, top: within(spot.top, card.height, room.height) }
  if (left >= EDGE) return { left, top: within(spot.top, card.height, room.height) }
  const under = spot.bottom + GAP
  const over = spot.top - GAP - card.height
  const top = under + card.height + EDGE <= room.height || over < EDGE ? under : over
  return { left: within(spot.left, card.width, room.width), top: within(top, card.height, room.height) }
}
