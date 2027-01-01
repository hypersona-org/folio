import { describe, expect, it } from 'vitest'
import { mountSlide, renderDeck } from './render'
import { withoutClosing } from './deck'
import { dropWords, nextItem, setWords, wordsAt } from './words'

const DECK = `---
marp: true
---

###### 1 · Start
# Season **2027** #

First line
second line

- Beans
  by the fence
- [x] Peas
  - Early ones
3. Third
4) Fourth

> Said once,
> and well.

Under
===

![w:200](https://example.org/a.png)

[Plan.pdf](https://example.org/plan)

\\# no heading

1. Loose

2. Points
`

/** What can be typed on, as the drawn slide says it: the tag, the lines and the words. */
function drawn(markdown: string, slide = 0) {
  const target = document.createElement('div')
  mountSlide(target, renderDeck(markdown).slides[slide]!, new Map())
  return [...target.querySelectorAll<HTMLElement>('[data-lines]')].map(el => ({ el, words: wordsAt(markdown, el.dataset.lines, el.localName) }))
}

const find = (markdown: string, text: string) => drawn(markdown).find(each => each.words?.text === text)!.words!

describe('the words on a slide', () => {
  it('finds the source of every heading, paragraph and point, and leaves pictures and files alone', () => {
    expect(drawn(DECK).map(({ words }) => words && [words.kind, words.lead, words.text])).toEqual([
      ['heading', '###### ', '1 · Start'],
      ['heading', '# ', 'Season **2027**'],
      ['text', '', 'First line\nsecond line'],
      ['item', '- ', 'Beans\nby the fence'],
      ['item', '- [x] ', 'Peas'],
      ['item', '  - ', 'Early ones'],
      ['item', '3. ', 'Third'],
      ['item', '4) ', 'Fourth'],
      ['text', '> ', 'Said once,\nand well.'],
      ['heading', '', 'Under'],
      undefined,
      undefined,
      ['text', '', '# no heading'],
      ['item', '1. ', 'Loose'],
      ['item', '2. ', 'Points'],
    ])
  })

  it('writes the same bytes back when the words are the same', () => {
    for (const { words } of drawn(DECK)) {
      if (words === undefined || words.text === 'Season **2027**') continue
      expect(setWords(DECK, words, words.text).markdown).toBe(DECK)
    }
  })

  it('changes only the lines of those words', () => {
    expect(setWords(DECK, find(DECK, 'Season **2027**'), 'Season 2028').markdown).toBe(DECK.replace('# Season **2027** #', '# Season 2028'))
    expect(setWords(DECK, find(DECK, 'Said once,\nand well.'), 'Said\n\ntwice\nor more').markdown).toBe(DECK.replace('> Said once,\n> and well.', '> Said\n> twice\n> or more'))
    expect(setWords(DECK, find(DECK, 'Peas'), 'Peas\nin rows').markdown).toBe(DECK.replace('- [x] Peas', '- [x] Peas\n      in rows'))
    expect(setWords(DECK, find(DECK, 'Under'), 'Over\nit').markdown).toBe(DECK.replace('Under\n===', 'Over it\n==='))
  })

  it.each(['---', '# A', '- a', '1. a', '===', '> a', '***', 'C #', '<!-- a -->', '```', '| a', '-', '2)'])('keeps “%s” as words, on the slide and when it is typed on again', (text) => {
    for (const was of ['1 · Start', 'First line\nsecond line', 'Peas', 'Said once,\nand well.']) {
      const { markdown, words } = setWords(DECK, find(DECK, was), text)
      expect(renderDeck(markdown).slides).toHaveLength(1)
      const now = drawn(markdown).find(({ words: each }) => each?.from === words.from)!
      expect(now.words!.text).toBe(text)
      expect(now.words!.to).toBe(words.to)
      expect(now.el.textContent.trim()).toContain(text)
      expect(drawn(markdown)).toHaveLength(drawn(DECK).length)
    }
  })

  it('starts a new point after one, with the next number', () => {
    const next = nextItem(DECK, find(DECK, 'Third'), 'And this')
    expect(next.markdown).toBe(DECK.replace('3. Third\n', '3. Third\n4. And this\n'))
    expect(nextItem(DECK, find(DECK, 'Peas'), '').markdown).toBe(DECK.replace('- [x] Peas\n', '- [x] Peas\n- [ ] \n'))
    const empty = nextItem(DECK, find(DECK, 'Beans\nby the fence'), '')
    const there = drawn(empty.markdown).find(({ words }) => words?.from === empty.words.from)!
    expect([there.el.localName, there.words!.text, there.words!.lead]).toEqual(['li', '', '- '])
  })

  it('takes words away with the empty line they left', () => {
    expect(dropWords(DECK, find(DECK, 'First line\nsecond line'))).toBe(DECK.replace('First line\nsecond line\n\n', ''))
    expect(dropWords(DECK, find(DECK, 'Early ones'))).toBe(DECK.replace('  - Early ones\n', ''))
  })

  it('leaves out the signs that close a heading, and keeps those of a word', () => {
    expect(['Costs ##', 'C#', 'C# #', '##', 'Plain '].map(withoutClosing)).toEqual(['Costs', 'C#', 'C#', '', 'Plain'])
    const deck = '## Learn C# ##\n'
    expect(wordsAt(deck, '0-1', 'h2')!.text).toBe('Learn C#')
    expect(setWords(deck, wordsAt(deck, '0-1', 'h2')!, 'Learn\n\n C# ').markdown).toBe('## Learn C#\n')
  })

  it('keeps the line ends of a deck from Windows', () => {
    const deck = '# A\r\n\r\nWords\r\n'
    expect(setWords(deck, wordsAt(deck, '2-3', 'p')!, 'More\nwords').markdown).toBe('# A\r\n\r\nMore\r\nwords\r\n')
  })
})
