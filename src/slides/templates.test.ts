import { describe, expect, it } from 'vitest'
import { parseDeck } from './deck'
import { addLayoutAfter, LAYOUTS, layoutOf, previewSlides, renameDeck, setTheme, STARTERS, starterMarkdown, themeOf } from './templates'

describe('starter decks', () => {
  it('make a deck with the name on the cover, in the title and in the footer, in the chosen theme', () => {
    const markdown = starterMarkdown('update', 'Allotment season 2027', 'night')
    const deck = parseDeck(markdown)
    expect(deck.title).toBe('Allotment season 2027')
    expect(deck.footer).toBe('Allotment season 2027')
    expect(themeOf(markdown)).toBe('night')
    expect(deck.slides[0]!.title).toBe('Allotment season 2027')
    expect(deck.slides).toHaveLength(6)
  })

  it.each(STARTERS.map(s => [s.key, s.note]))('%s has as many slides as its note says', (key, note) => {
    const count = Number(/^(\d+) slides/.exec(note)?.[1])
    expect(parseDeck(starterMarkdown(key, 'A deck')).slides).toHaveLength(count)
  })

  it('quotes a name YAML would read as something else', () => {
    const markdown = starterMarkdown('blank', 'Plan: phase 2 #1')
    expect(markdown).toContain('title: "Plan: phase 2 #1"')
    expect(parseDeck(markdown).title).toBe('Plan: phase 2 #1')
  })

  it.each(['true', 'no', 'null', '2026', '1.5', '2026-05-01'])('quotes %s, which YAML would read as something other than text', (name) => {
    const markdown = starterMarkdown('blank', name)
    expect(markdown).toContain(`title: "${name}"`)
    expect(markdown).toContain(`footer: "${name}"`)
    expect(parseDeck(markdown).title).toBe(name)
  })

  it('names a deck with no name Untitled deck', () => {
    expect(parseDeck(starterMarkdown('blank', '  ')).title).toBe('Untitled deck')
  })
})

describe('layouts', () => {
  it('reads a slide\'s layout from its class, and a slide with none as Title and points', () => {
    expect(layoutOf('<!-- _class: number -->\n\n# 72%')).toBe('number')
    expect(layoutOf('<!-- _class: lead quote -->\n\n> A')).toBe('quote')
    expect(layoutOf('## A title')).toBe('points')
  })

  it.each(STARTERS.map(s => [s.key, s.preview]))('the %s gallery card draws the cover and its preview layouts', (key, preview) => {
    const slides = parseDeck(starterMarkdown(key, 'A deck')).slides
    const picked = previewSlides(key)
    expect(picked[0]).toBe(0)
    expect(picked.slice(1).map(i => layoutOf(slides[i]!.text))).toEqual(preview)
  })

  it.each(LAYOUTS.map(l => [l.key]))('%s adds one slide after the one asked for', (key) => {
    const before = starterMarkdown('blank', 'Deck')
    const after = addLayoutAfter(before, 0, key)
    const slides = parseDeck(after).slides
    expect(slides).toHaveLength(3)
    expect(slides[1]!.text).toContain(LAYOUTS.find(l => l.key === key)!.markdown)
    expect(slides[2]!.title).toBe('What we will do')
  })

  it('adds at the end when the slide is past the last one', () => {
    const after = addLayoutAfter(starterMarkdown('blank', 'Deck'), 9, 'quote')
    expect(parseDeck(after).slides.at(-1)!.text).toContain('_class: quote')
  })
})

describe('themes', () => {
  it('reads folio and no theme as Paper', () => {
    expect(themeOf('---\nmarp: true\ntheme: folio\n---\n\n# A')).toBe('paper')
    expect(themeOf('# A')).toBe('paper')
  })

  it('changes only the theme line', () => {
    const before = starterMarkdown('plan', 'Deck', 'paper')
    const after = setTheme(before, 'studio')
    expect(themeOf(after)).toBe('studio')
    expect(after.replace('theme: studio', 'theme: paper')).toBe(before)
  })

  it('adds front matter to a deck that has none', () => {
    expect(themeOf(setTheme('# A\n', 'night'))).toBe('night')
  })
})

describe('rename', () => {
  it('renames the title, and the footer and cover where they still say the old name', () => {
    const after = renameDeck(starterMarkdown('blank', 'Allotment season 2027'), 'Allotment season 2028')
    const deck = parseDeck(after)
    expect(deck.title).toBe('Allotment season 2028')
    expect(deck.footer).toBe('Allotment season 2028')
    expect(deck.slides[0]!.title).toBe('Allotment season 2028')
    expect(after).not.toContain('2027')
  })

  it('leaves a cover heading the person changed alone', () => {
    const before = starterMarkdown('blank', 'Garden').replace('# Garden', '# Our garden in spring')
    const deck = parseDeck(renameDeck(before, 'Garden 2028'))
    expect(deck.title).toBe('Garden 2028')
    expect(deck.slides[0]!.title).toBe('Our garden in spring')
  })

  it.each(['Budget $1 vs $2', 'Plan $& more', 'A $` and $\' deck'])('keeps a name with %s as typed, not as a replacement pattern', (name) => {
    const after = renameDeck(starterMarkdown('blank', 'Garden'), name)
    const deck = parseDeck(after)
    expect(deck.title).toBe(name)
    expect(deck.footer).toBe(name)
    expect(deck.slides[0]!.title).toBe(name)
    expect(after).toContain(`# ${name}\n`)
    expect(after.match(/^title:/gm)).toHaveLength(1)
  })

  it('keeps the old name for an empty one', () => {
    const before = starterMarkdown('blank', 'Garden')
    expect(renameDeck(before, '   ')).toBe(before)
  })
})

describe('layoutOf edge cases', () => {
  it('reads the class with any spacing and ignores a comment that does not close', () => {
    expect(layoutOf('<!--_class:quote-->')).toBe('quote')
    expect(layoutOf('<!--  _class:   lead   number  -->')).toBe('number')
    expect(layoutOf('<!-- _class: quote > <!-- _class: part -->')).toBe('part')
    expect(layoutOf('<!-- _class: quote')).toBe('points')
  })
})
