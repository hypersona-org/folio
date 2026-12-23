import { afterEach, describe, expect, it, vi } from 'vitest'
import { openAudience } from './audience'
import { opensWindows } from './test/window'

afterEach(() => { vi.restoreAllMocks() })

describe('the window for the audience', () => {
  it('opens empty, with the name of the deck, room for the slide and one line on how to place it', () => {
    const { open, opened } = opensWindows()
    const audience = openAudience('Allotment season 2027')!
    // No address: the window holds nothing but what this page puts in it.
    expect(open).toHaveBeenCalledWith('', 'folio-audience', expect.stringContaining('popup'))
    const doc = opened[0]!.document
    expect(doc.title).toBe('Allotment season 2027')
    expect(doc.body.contains(audience.room)).toBe(true)
    expect(doc.body.textContent).toBe('Move this window to the big screen, then click it to fill that screen')
    expect(doc.querySelector('script')).toBeNull()
  })

  it('fills its screen on a click, and drops the line', () => {
    const { opened } = opensWindows()
    openAudience('Deck')
    const doc = opened[0]!.document
    Object.defineProperty(doc, 'fullscreenElement', { value: null })
    const fill = vi.fn(() => Promise.reject(new Error('refused')))
    doc.documentElement.requestFullscreen = fill
    doc.documentElement.click()
    expect(fill).toHaveBeenCalledOnce()
    expect(doc.querySelector('.hint')).toBeNull()
  })

  it('is gone once it is closed, shows another document, or shows another site', () => {
    const { opened } = opensWindows()
    const closed = openAudience('Deck')!
    expect(closed.gone()).toBe(false)
    closed.close()
    expect(closed.gone()).toBe(true)

    const reloaded = openAudience('Deck')!
    opened[1]!.document = document.implementation.createHTMLDocument('')
    expect(reloaded.gone()).toBe(true)

    const elsewhere = openAudience('Deck')!
    Object.defineProperty(opened[2], 'document', { get: () => { throw new Error('cross-origin') } })
    expect(elsewhere.gone()).toBe(true)
  })

  it('is undefined when the browser blocks it', () => {
    opensWindows(true)
    expect(openAudience('Deck')).toBeUndefined()
  })
})
