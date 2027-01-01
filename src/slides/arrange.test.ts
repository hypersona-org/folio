import { describe, expect, it } from 'vitest'
import { copySlide, moveSlide, removeSlide, setLayout } from './arrange'
import { parseDeck } from './deck'
import { layoutOf } from './templates'

const DECK = `---
marp: true
title: Season
---

# One

---

## Two

- a
<!-- say this -->

***

## Three`

const titles = (markdown: string) => parseDeck(markdown).slides.map(slide => slide.title)

describe('arranging slides', () => {
  it.each([[0, 2, ['Two', 'Three', 'One']], [2, 0, ['Three', 'One', 'Two']], [1, 2, ['One', 'Three', 'Two']]] as const)('moves slide %i to place %i', (from, to, order) => {
    const moved = moveSlide(DECK, from, to)
    expect(titles(moved)).toEqual(order)
    expect(moved.startsWith('---\nmarp: true\ntitle: Season\n---\n\n')).toBe(true)
    expect(moved).toContain('- a\n<!-- say this -->')
    // Moved back, every slide holds what it held.
    expect(parseDeck(moveSlide(moved, to, from)).slides.map(s => s.text.trim())).toEqual(parseDeck(DECK).slides.map(s => s.text.trim()))
  })

  it('leaves the deck alone when there is nowhere to move to', () => {
    expect(moveSlide(DECK, 1, 1)).toBe(DECK)
    expect(moveSlide(DECK, 0, 3)).toBe(DECK)
    expect(moveSlide(DECK, -1, 0)).toBe(DECK)
  })

  it('copies a slide with its notes right after it', () => {
    const twice = copySlide(DECK, 1)
    expect(titles(twice)).toEqual(['One', 'Two', 'Two', 'Three'])
    expect(parseDeck(twice).slides.map(s => s.notes)).toEqual(['', 'say this', 'say this', ''])
    expect(titles(copySlide(DECK, 2))).toEqual(['One', 'Two', 'Three', 'Three'])
  })

  it('deletes a slide with one separator, and never the only slide', () => {
    expect(titles(removeSlide(DECK, 0))).toEqual(['Two', 'Three'])
    expect(removeSlide(DECK, 1)).toBe(DECK.replace(/## Two[\s\S]*\*\*\*\n\n/, ''))
    expect(titles(removeSlide(DECK, 2))).toEqual(['One', 'Two'])
    const one = '# Alone\n'
    expect(removeSlide(one, 0)).toBe(one)
  })

  it('gives a slide another layout and keeps its words and its other classes', () => {
    const quote = setLayout(DECK, 1, 'quote')
    expect(parseDeck(quote).slides.map(s => layoutOf(s.text))).toEqual(['points', 'quote', 'points'])
    expect(setLayout(quote, 1, 'points')).toBe(DECK)
    const own = '<!-- _class: lead cover -->\n\n# A\n'
    expect(setLayout(own, 0, 'number')).toBe('<!-- _class: number lead -->\n\n# A\n')
    expect(setLayout(own, 0, 'points')).toBe('<!-- _class: lead -->\n\n# A\n')
    expect(setLayout(DECK, 0, 'points')).toBe(DECK)
  })
})
