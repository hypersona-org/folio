import { describe, expect, it } from 'vitest'
import { followed } from './follow'

describe('following an entry of a row that was changed elsewhere', () => {
  const row = ['a', 'b', 'c', 'd']

  it('keeps its place before the change, and moves with what came or went before it', () => {
    expect(followed(row, ['a', 'b', 'x', 'd'], 1)).toBe(1)
    expect(followed(row, ['a', 'x', 'y', 'b', 'c', 'd'], 2)).toBe(4)
    expect(followed(row, ['c', 'd'], 3)).toBe(1)
    expect(followed(row, [...row, 'e'], 3)).toBe(3)
  })

  it('knows no place for an entry that was itself changed or taken out', () => {
    expect(followed(row, ['a', 'x', 'c', 'd'], 1)).toBeUndefined()
    expect(followed(row, ['a', 'c', 'd'], 1)).toBeUndefined()
    expect(followed(row, [], 0)).toBeUndefined()
  })

  it('finds an entry that was moved, when it is the only one like it', () => {
    expect(followed(row, ['a', 'c', 'd', 'b'], 1)).toBe(3)
    expect(followed(row, ['a', 'c', 'b', 'b', 'd', 'e'], 1)).toBeUndefined()
  })

  it('does not count an entry twice in a row of equals', () => {
    expect(followed(['a', 'a'], ['a', 'a', 'a'], 1)).toBe(1)
    expect(followed(['a', 'a', 'a'], ['a', 'a'], 2)).toBeUndefined()
  })
})
