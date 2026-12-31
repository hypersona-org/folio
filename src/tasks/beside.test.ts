import { describe, expect, it } from 'vitest'
import { beside } from './beside'

const room = { width: 1440, height: 900 }
const card = { width: 396, height: 500 }
const spot = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height })

describe('Where the card of a to-do stands', () => {
  it('stands to the right of a card on the board, level with it', () => {
    expect(beside(spot(290, 340, 260, 120), card, room)).toEqual({ left: 558, top: 340 })
  })

  it('stands to the left of one in the last column', () => {
    expect(beside(spot(1140, 340, 260, 120), card, room)).toEqual({ left: 736, top: 340 })
  })

  it('stands under a row as wide as the page, or over it near the bottom', () => {
    expect(beside(spot(290, 200, 1120, 44), card, room)).toEqual({ left: 290, top: 252 })
    expect(beside(spot(290, 780, 1120, 44), card, room)).toEqual({ left: 290, top: 272 })
  })

  it('stays whole in the window', () => {
    expect(beside(spot(290, 860, 260, 120), card, room)).toEqual({ left: 558, top: 388 })
    // No room under or over: it lies over the row, from the edge at the bottom.
    expect(beside(spot(290, 420, 1120, 44), card, room)).toEqual({ left: 290, top: 388 })
    expect(beside(spot(290, 420, 1120, 44), { width: 396, height: 2000 }, room).top).toBe(12)
  })

  it('stands in the middle when nothing was pressed', () => {
    expect(beside(undefined, card, room)).toEqual({ left: 522, top: 200 })
  })
})
