import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { night, turn } from '@/suite/night'
import { effectScope, nextTick, ref } from 'vue'
import { COVERS, coverIri, ownCover, pageCover } from './covers'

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

describe('the cover at the top of a page', () => {
  /** A page whose cover changes, and pictures that come when the test says so. */
  function page(first?: string) {
    const cover = ref(first)
    const asked = new Map<string, (picture: string | undefined) => void>()
    const load = (iri: string) => new Promise<string | undefined>((resolve) => { asked.set(iri, resolve) })
    const shown = effectScope().run(() => pageCover(() => cover.value, load))!
    const came = async (iri: string) => {
      asked.get(iri)!(`blob:${iri}`)
      await nextTick()
    }
    return { cover, asked, came, ...shown }
  }

  it('is no picture of the page before while its own is on its way, and a late one does not take its place', async () => {
    const { cover, src, came } = page('beds')
    await came('beds')
    expect(src.value).toBe('blob:beds')
    cover.value = 'shed'
    await nextTick()
    expect(src.value).toBeUndefined()
    cover.value = 'pond'
    await nextTick()
    await came('pond')
    await came('shed')
    expect(src.value).toBe('blob:pond')
    cover.value = undefined
    await nextTick()
    expect(src.value).toBeUndefined()
  })

  it('is a Folio cover at once, also when a picture of the page before comes late, and asks for nothing', async () => {
    const { cover, src, tall, asked, came } = page('beds')
    cover.value = coverIri('sea')
    expect(src.value).toBe('/covers/sea.svg')
    await nextTick()
    await came('beds')
    expect(src.value).toBe('/covers/sea.svg')
    expect([...asked.keys()]).toEqual(['beds'])
    expect(tall.value).toBe(false)
    cover.value = coverIri('studio')
    expect(tall.value).toBe(true)
  })

  it('has the drawing by day for paper, only while the screen shows the one by night', async () => {
    const { cover, src, paper, came } = page(coverIri('sea'))
    expect(paper.value).toBeUndefined()
    turn()
    expect([src.value, paper.value]).toEqual(['/covers/sea-night.svg', '/covers/sea.svg'])
    cover.value = 'beds'
    await nextTick()
    await came('beds')
    expect([src.value, paper.value]).toEqual(['blob:beds', undefined])
  })
})
