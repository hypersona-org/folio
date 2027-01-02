import { describe, expect, it } from 'vitest'
import { EMOJI } from './emoji'
import { shownIcon, shownTitle } from './details'

describe('page details', () => {
  it('shows the title, else the first heading, else New page', () => {
    expect(shownTitle({ title: 'Stored', mentions: [] }, '# Heading')).toBe('Stored')
    expect(shownTitle({ mentions: [] }, 'Intro\n\n# Heading\n')).toBe('Heading')
    expect(shownTitle({ mentions: [] }, '')).toBe('New page')
  })
})

describe('the icon a page shows', () => {
  it('is one sign, whatever is stored', () => {
    for (const [stored, icon] of [['🌱', '🌱'], [' 🌱🌻🌳 ', '🌱'], ['👩‍🌾🥕', '👩‍🌾'], ['🗺️', '🗺️'], ['🇧🇪🇵🇹', '🇧🇪'], ['👍🏽', '👍🏽'], ['1️⃣', '1️⃣'], ['Garden', 'G'],
      ['🌱\u200D🌻\u200D🌳\u200D🍅', '🌱'], [`a${'\u0301'.repeat(40)}`, 'a']])
      expect(shownIcon(stored), stored).toEqual({ icon })
    for (const { char } of EMOJI) expect(shownIcon(char), char).toEqual({ icon: char })
    for (const none of [undefined, '', '  ']) expect(shownIcon(none)).toEqual({})
  })
})

describe('the access Docs asks for', () => {
  it('asks each kind only its own actions, one item per set: adds and changes to-dos, never deletes them, and only reads decks', async () => {
    const { PARTS } = await import('@/suite/parts')
    const { DECK, DOCUMENT, SUGGESTION, PERSON, IMAGE, TODO } = await import('./vocab')
    expect(PARTS.docs.access).toEqual([
      expect.objectContaining({ datatypes: [DOCUMENT], actions: ['read', 'create', 'modify', 'delete'] }),
      expect.objectContaining({ datatypes: [SUGGESTION], actions: ['read', 'modify', 'delete'] }),
      expect.objectContaining({ datatypes: [PERSON, IMAGE], actions: ['read'] }),
      expect.objectContaining({ datatypes: [TODO], actions: ['read', 'create', 'modify'] }),
      expect.objectContaining({ datatypes: [DECK], actions: ['read'] }),
    ])
    // Hypersona refuses a request whose details name more than one purpose (AuthorizationDetails).
    expect(new Set((PARTS.docs.access as { purpose?: string }[]).map(item => item.purpose)).size).toBe(1)
  })
})

describe('shownTitle edge cases', () => {
  it('reads a heading whose text starts on a later line, and skips a bare mark at the end', () => {
    expect(shownTitle({ mentions: [] }, '#  \n  Late  ')).toBe('Late')
    expect(shownTitle({ mentions: [] }, 'Intro\n#   ')).toBe('New page')
    expect(shownTitle({ mentions: [] }, '#\tTabbed title \t')).toBe('Tabbed title')
  })
})
