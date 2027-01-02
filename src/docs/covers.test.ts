import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { night, turn } from '@/suite/night'
import { COVERS, coverIri, ownCover } from './covers'

const FILES = join(import.meta.dirname, '..', '..', 'public', 'covers')

afterEach(() => {
  if (night.value) turn()
})

describe('Folio’s covers', () => {
  it('have a drawing for the day and one for the night, and nothing else lies beside them', () => {
    expect(readdirSync(FILES).sort()).toEqual(COVERS.flatMap(({ id }) => [`${id}-night.svg`, `${id}.svg`]).sort())
    for (const file of readdirSync(FILES)) {
      const drawing = new DOMParser().parseFromString(readFileSync(join(FILES, file), 'utf8'), 'image/svg+xml')
      expect(drawing.querySelector('parsererror'), file).toBeNull()
      // A picture loads nothing from elsewhere.
      expect(drawing.documentElement.outerHTML.replaceAll('http://www.w3.org/2000/svg', ''), file).not.toMatch(/https?:|href|@import/)
    }
  })

  it('change at night, while the address that a page stores stays the same', () => {
    expect(ownCover(coverIri('lisbon'))).toBe('/covers/lisbon.svg')
    turn()
    expect(ownCover(coverIri('lisbon'))).toBe('/covers/lisbon-night.svg')
    expect(coverIri('lisbon')).toBe('https://folio.hypersona.org/covers/lisbon.svg')
  })

  it('are only the ones Folio has', () => {
    for (const other of ['https://folio.hypersona.org/covers/attic.svg', 'https://folio.hypersona.org/covers/sea-night.svg', 'https://h.example/covers/sea.svg'])
      expect(ownCover(other)).toBeUndefined()
  })
})
