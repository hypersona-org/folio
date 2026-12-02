import { describe, expect, it } from 'vitest'
import { Marp } from '@marp-team/marp-core'
import { addSlideAfter, appendToSlide, mediaMarkdown, parseDeck, setNotes, slideAt, starterDeck } from './deck'

const DECK = `---
marp: true
theme: folio
paginate: true
title: Allotment season 2027
footer: Allotment season 2027
author: Claude
---

<!-- _class: cover -->

# Allotment season 2027

---

###### 2 · The plan

## Three beds this season

- Bed 1: garlic, in since October
- Bed 2: seed potatoes, order by 26 Nov

![Frost on the beds w:420](https://app.example/p/p1/r/photo)

<!-- Start with the garlic, it is the good news. -->

---

## What it costs

\`\`\`
---
not a slide break inside code
\`\`\`

Total
-----

[seed-order.pdf](https://app.example/p/p1/r/pdf)
`

function marpCount(markdown: string): number {
  return new Marp({ html: false }).render(markdown).comments.length
}

describe('a deck', () => {
  it('splits slides where Marp does, not inside code or under a setext heading', () => {
    const deck = parseDeck(DECK)
    expect(deck.slides).toHaveLength(3)
    expect(deck.slides).toHaveLength(marpCount(DECK))
    expect(parseDeck(starterDeck('Garden')).slides).toHaveLength(marpCount(starterDeck('Garden')))
  })

  it('reads titles, kickers, notes and media', () => {
    const deck = parseDeck(DECK)
    expect(deck.title).toBe('Allotment season 2027')
    expect(deck.footer).toBe('Allotment season 2027')
    expect(deck.slides.map(s => s.title)).toEqual(['Allotment season 2027', 'Three beds this season', 'What it costs'])
    expect(deck.slides[1]!.kicker).toBe('2 · The plan')
    expect(deck.slides[0]!.notes).toBe('')
    expect(deck.slides[1]!.notes).toBe('Start with the garlic, it is the good news.')
    expect(deck.slides[1]!.media).toEqual(['https://app.example/p/p1/r/photo'])
    expect(deck.slides[2]!.media).toEqual(['https://app.example/p/p1/r/pdf'])
  })

  it('changes one slide\'s notes and leaves the rest of the text as it was', () => {
    const changed = setNotes(DECK, 1, 'Ask Anna about the fence.')
    expect(parseDeck(changed).slides[1]!.notes).toBe('Ask Anna about the fence.')
    expect(changed.replace('Ask Anna about the fence.', 'Start with the garlic, it is the good news.')).toBe(DECK)
    const added = setNotes(DECK, 2, 'Say the total last.')
    expect(parseDeck(added).slides[2]!.notes).toBe('Say the total last.')
    expect(parseDeck(added).slides).toHaveLength(3)
    const removed = setNotes(DECK, 1, '')
    expect(parseDeck(removed).slides[1]!.notes).toBe('')
    expect(removed).not.toContain('Start with the garlic')
  })

  it('keeps notes inside one comment, whatever the person types', () => {
    const changed = setNotes(DECK, 1, 'a --> b <!-- c')
    expect(parseDeck(changed).slides).toHaveLength(3)
    expect(parseDeck(changed).slides[1]!.notes).not.toContain('-->')
  })

  it('adds media before the slide\'s notes', () => {
    const line = mediaMarkdown('video', 'https://app.example/p/p1/r/walk', 'plot-walk.mp4', 'A walk round the plot')
    expect(line).toBe('![video A walk round the plot](https://app.example/p/p1/r/walk)')
    const changed = appendToSlide(DECK, 1, line)
    const slide = parseDeck(changed).slides[1]!
    expect(slide.media).toContain('https://app.example/p/p1/r/walk')
    expect(slide.text.indexOf(line)).toBeLessThan(slide.text.indexOf('<!-- Start'))
    expect(parseDeck(changed).slides).toHaveLength(3)
  })

  it('writes alt text and size for a picture, and a link for a file', () => {
    expect(mediaMarkdown('image', 'https://a/r/1', 'x.jpg', 'Frost [on] the beds')).toBe('![Frost  on  the beds w:420](https://a/r/1)')
    expect(mediaMarkdown('file', 'https://a/r/2', 'seed-order.pdf')).toBe('[seed-order.pdf](https://a/r/2)')
  })

  it('finds the slide under a cursor', () => {
    const deck = parseDeck(DECK)
    expect(slideAt(deck, DECK.indexOf('Bed 2'))).toBe(1)
    expect(slideAt(deck, DECK.length)).toBe(2)
    expect(slideAt(deck, 0)).toBe(0)
  })
})

describe('addSlideAfter', () => {
  const DECK = '---\nmarp: true\n---\n\n# One\n\n---\n\n## Two\n\n- a\n'
  it('adds an empty slide after the one given, and the deck reads one more slide there', () => {
    const next = addSlideAfter(DECK, 0)
    expect(parseDeck(next).slides.map(s => s.title)).toEqual(['One', 'New slide', 'Two'])
    expect(next.startsWith('---\nmarp: true\n---\n\n# One\n')).toBe(true)
  })

  it('adds one at the end after the last slide', () => {
    const next = addSlideAfter(DECK, 1)
    expect(parseDeck(next).slides.map(s => s.title)).toEqual(['One', 'Two', 'New slide'])
    expect(next).toContain('- a\n\n---\n\n## New slide\n')
  })
})
