import { afterEach, describe, expect, it } from 'vitest'
import { basesKey, clashBases } from './bases'

const PERSONA = 'p1'
const kept = () => window.localStorage.getItem(basesKey(PERSONA))
afterEach(() => window.localStorage.clear())

describe('what both sides started from when a page changed here and elsewhere', () => {
  it('is there for another part of Folio, and goes once the page was merged', () => {
    clashBases(PERSONA).note('page', 'old', 'mine')
    clashBases(PERSONA).note('other', 'a', 'b')
    const docs = clashBases(PERSONA)
    expect(docs.of('page', 'mine')).toBe('old')
    docs.drop('page')
    expect(docs.of('page', 'mine')).toBeUndefined()
    expect(docs.of('other', 'b')).toBe('a')
    docs.drop('other')
    expect(kept()).toBeNull()
  })

  it('is the oldest text of several changes that waited, and the newer one of a later clash', () => {
    const bases = clashBases(PERSONA)
    bases.note('page', 'old', 'one')
    bases.note('page', 'one', 'two')
    expect(bases.of('page', 'two')).toBe('old')
    bases.note('page', 'three', 'four')
    expect(bases.of('page', 'four')).toBe('three')
  })

  it('is not known for another text than the one that clashed', () => {
    const bases = clashBases(PERSONA)
    bases.note('page', 'old', 'mine')
    expect(bases.of('page', 'something else')).toBeUndefined()
  })

  it('goes with a disconnect, and an answer that comes in later leaves nothing', () => {
    const bases = clashBases(PERSONA)
    bases.note('page', 'old', 'mine')
    bases.forget()
    bases.note('page', 'old', 'mine')
    expect(kept()).toBeNull()
  })

  it('is not known where the browser keeps nothing', () => {
    const bases = clashBases(PERSONA, () => { throw new Error('denied') })
    bases.note('page', 'old', 'mine')
    expect(bases.of('page', 'mine')).toBeUndefined()
    window.localStorage.setItem(basesKey(PERSONA), 'not JSON')
    expect(clashBases(PERSONA).of('page', 'mine')).toBeUndefined()
  })
})
