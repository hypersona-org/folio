import { describe, expect, it } from 'vitest'
import { slideFor, within } from './moves'

describe('the keys of a presentation', () => {
  it.each(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'])('goes on with "%s", and stays on the last slide', (key) => {
    expect(slideFor(key, 0, 3)).toBe(1)
    expect(slideFor(key, 2, 3)).toBe(2)
  })

  it.each(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'])('goes back with "%s", and stays on the first slide', (key) => {
    expect(slideFor(key, 2, 3)).toBe(1)
    expect(slideFor(key, 0, 3)).toBe(0)
  })

  it('goes to the ends with Home and End, and nowhere with another key', () => {
    expect(slideFor('Home', 2, 3)).toBe(0)
    expect(slideFor('End', 0, 3)).toBe(2)
    expect(slideFor('a', 1, 3)).toBeUndefined()
  })

  it('has a first slide in an empty deck', () => {
    expect(within(4, 0)).toBe(0)
    expect(slideFor('End', 0, 0)).toBe(0)
  })
})
