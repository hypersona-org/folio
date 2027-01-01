import { describe, expect, it } from 'vitest'
import { addPage, blankDeck, deckFromPage } from './frompage'
import { parseDeck } from './deck'
import { mountSlide, renderDeck } from './render'
import { layoutOf } from './templates'

const PAGE = `We open the **studio** for a day. Everyone can throw a bowl.

## Who does what

Ask early.

- [ ] Jonas brings the tent
- [x] [Mieke](https://example.org/m) makes soup
- c
- d
- e
- f
- g

---

## What a visitor said

> An open door works better
> than a poster.

### The costs

| What | Cost |
|---|---|
| Tent | 280 |

## Words only

- - -

It rains -- maybe. We go on.

\`\`\`
## not a heading
\`\`\`
`

describe('slides from a page', () => {
  it('makes a slide of every heading, and keeps the rest of the text in the notes', () => {
    const deck = parseDeck(deckFromPage('Open studio day', PAGE, 'paper'))
    expect(deck.title).toBe('Open studio day')
    expect(deck.slides.map(s => [layoutOf(s.text), s.title])).toEqual([
      ['cover', 'Open studio day'], ['points', 'Who does what'], ['quote', 'An open door works better than a poster.'], ['points', 'The costs'], ['points', 'Words only'],
    ])
    const [cover, who, said, costs, words] = deck.slides
    expect(cover!.text).toContain('We open the studio for a day.')
    expect(cover!.notes).toBe('Everyone can throw a bowl.')
    expect(who!.text.match(/^- .*$/gm)).toEqual(['- Jonas brings the tent', '- Mieke makes soup', '- c', '- d', '- e', '- f'])
    expect(who!.notes).toBe('Ask early.\ng')
    expect(said!.text).toContain('What a visitor said')
    expect(costs!.text).toContain('- What, Cost\n- Tent, 280')
    expect(words!.text).toContain('It rains -- maybe.')
    expect(words!.notes).toBe('We go on.\n## not a heading')
  })

  it('reads headings, points and links as the page shows them', () => {
    const page = '## Learn C# ##\n\n- [x]  Read <b>all</b> of it\n-  a < b\n- See [To-dos](https://example.org/l "folio:todos") today\n'
    const slide = parseDeck(deckFromPage('A page', page, 'paper')).slides[1]!
    expect(slide.title).toBe('Learn C#')
    expect(slide.text.match(/^- .*$/gm)).toEqual(['- Read all of it', '- a < b', '- See  today'])
  })

  it('loses no sign of the words, and keeps them words on the slide', () => {
    const page = [
      '## Set max_row_count', '', '- Keep temp < 20 and pressure > 3', '- 5 * 3 * 2', '- \\*not slanted\\*', '- `a_b` and \\<b>', '- one<br>two', '',
      '#### Small', '', '```sh', 'run --fast', '  # indented', '```', '',
      '## Said', '', '> Well', '', '```', 'echo --> x', '```', '',
      '## Looks', '', 'First. color: red', '',
    ].join('\n')
    const markdown = deckFromPage('A *star*', page, 'paper')
    const deck = parseDeck(markdown)
    expect(deck.slides.map(slide => slide.title)).toEqual(['A *star*', 'Set max_row_count', 'Well', 'Looks'])
    const target = document.createElement('div')
    const words = renderDeck(markdown).slides.map((slide) => {
      mountSlide(target, slide, new Map())
      return [...target.querySelectorAll('h1, h2, li, p')].map(el => el.textContent.trim())
    })
    expect(words).toEqual([
      ['A *star*'],
      ['Set max_row_count', 'Keep temp < 20 and pressure > 3', '5 * 3 * 2', '*not slanted*', 'a_b and <b>', 'one two'],
      ['Well', 'Said'],
      ['Looks', 'First.'],
    ])
    // A note that reads like a setting of Marp stays a note.
    expect(deck.slides.map(slide => slide.notes)).toEqual(['', 'Small\nrun --fast\n  # indented', 'echo ––> x', 'Looks\ncolor: red'])
  })

  it('adds the slides at the end of a deck, or in place of its one empty slide', () => {
    expect(parseDeck(addPage('# Mine\n', 'A page', '## More\n')).slides.map(s => s.title)).toEqual(['Mine', 'A page', 'More'])
    const filled = addPage(blankDeck(), 'A page', '## More\n')
    expect(parseDeck(filled).slides.map(s => s.title)).toEqual(['A page', 'More'])
    expect(filled.startsWith('---\nmarp: true\ntheme: paper\npaginate: true\n---\n\n<!-- _class: cover -->\n\n# A page')).toBe(true)
  })
})
