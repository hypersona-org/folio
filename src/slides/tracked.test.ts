import { describe, expect, it } from 'vitest'
import { apply, label, locate, proposed, summary } from './tracked'

const DECK = `---
marp: true
---

# Cover

---

## Three beds

- Bed 3: beans along the fence

<!-- Start with the garlic. -->
`

describe('suggestions on a deck', () => {
  it('finds a change by its anchor and text, and by its text alone when the anchor moved', () => {
    expect(locate('a b c', { id: '1', anchor: 'a ', before: 'b' })).toBe(2)
    expect(locate('x b c', { id: '1', anchor: 'a ', before: 'b' })).toBe(2)
    expect(locate('a c', { id: '1', anchor: 'a ', before: 'b' })).toBe(-1)
    expect(locate('a c', { id: '1', after: 'z' })).toBe(3)
  })

  it('leaves the deck as it is when a suggestion no longer fits', () => {
    expect(apply(DECK, { id: '1', before: 'not in the deck', after: 'x' })).toBe(DECK)
  })

  it('says which slide each change lands on, and whether it is in the notes', () => {
    const { placed, stale, markdown } = proposed(DECK, [
      { id: 'line', anchor: '- Bed 3: beans along the fence\n', after: '- Shed roof in February, when Anna\'s tiles arrive\n' },
      { id: 'notes', anchor: 'Start with the garlic.', after: ' Mention the potatoes must be ordered this week.' },
      { id: 'gone', before: 'Bed 9', after: 'Bed 10' },
    ])
    expect(stale.map(s => s.id)).toEqual(['gone'])
    expect(placed.map(p => [p.suggestion.id, p.slide, p.inNotes])).toEqual([['line', 1, false], ['notes', 1, true]])
    expect(label(placed[0]!)).toBe('Slide 2 · Add line')
    expect(label(placed[1]!)).toBe('Slide 2 · Notes')
    expect(summary(placed[0]!)).toBe('Adds "Shed roof in February, when Anna\'s tiles arrive"')
    expect(markdown).toContain('- Shed roof in February')
    expect(markdown).toContain('garlic. Mention the potatoes')
  })

  it('uses the agent\'s reason as the summary when it gave one', () => {
    const { placed } = proposed(DECK, [{ id: '1', before: 'beans', after: 'peas', reason: 'Peas grow better there' }])
    expect(summary(placed[0]!)).toBe('Peas grow better there')
    expect(label(placed[0]!)).toBe('Slide 2 · Change')
  })
})
