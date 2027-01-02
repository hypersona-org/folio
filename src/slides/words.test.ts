import { describe, expect, it } from 'vitest'
import { mountSlide, renderDeck } from './render'
import { withoutClosing } from './deck'
import { dropWords, listed, marked, nextItem, setWords, wordsAt } from './words'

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

  it.each(['---', '# A', '- a', '1. a', '===', '> a', '***', 'C #', '<!-- a -->', '```', '| a', '-', '2)', '**', '[a]: https://x.test', '[x] a'])('keeps “%s” as words, on the slide and when it is typed on again', (text) => {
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

  describe('with a comment in the line', () => {
    const deck = '# <!-- fit --> Title\n\nWords <!-- ask Ann first --> go on\n\n- One <!-- a -->\n- Two\n\nSet <!-- b --> here\n===\n\nOpen <!-- over\nlines -->\n\n`<!-- code -->`\n'
    const all = () => drawn(deck).map(({ words }) => words)

    it('leaves it out of the field and where it is in the deck', () => {
      expect(all().map(words => words?.text)).toEqual(['Title', 'Words go on', 'One', 'Two', 'Set here', undefined, undefined])
      const write = (text: string, next: string) => setWords(deck, all().find(words => words?.text === text)!, next).markdown
      expect(write('Title', 'Titles')).toBe(deck.replace('Title', 'Titles'))
      expect(write('Words go on', 'More\nwords')).toBe(deck.replace('Words <!-- ask Ann first --> go on', 'More\nwords <!-- ask Ann first -->'))
      expect(write('One', 'One and <!-- typed')).toBe(deck.replace('One', 'One and \\<!-- typed'))
      expect(write('Set here', 'Here')).toBe(deck.replace('Set <!-- b --> here', 'Here <!-- b -->'))
    })

    it('does not copy it to a new point, and keeps it when the words go', () => {
      expect(nextItem(deck, all()[2]!, 'Next').markdown).toBe(deck.replace('- Two', '- Next\n- Two'))
      expect(dropWords(deck, all()[2]!)).toBe(deck.replace('- One <!-- a -->', '  <!-- a -->'))
      expect(dropWords(deck, all()[1]!)).toBe(deck.replace('Words <!-- ask Ann first --> go on', '<!-- ask Ann first -->'))
    })
  })

  it('writes a title that lost its words without the line under it, which would part two slides', () => {
    const deck = 'Title\n---\n\nWords\n'
    const empty = setWords(deck, wordsAt(deck, '0-2', 'h2')!, '')
    expect(empty.markdown).toBe('## \n\nWords\n')
    expect(setWords(empty.markdown, empty.words, 'New').markdown).toBe('## New\n\nWords\n')
  })

  it('keeps the line ends of a deck from Windows', () => {
    const deck = '# A\r\n\r\nWords\r\n'
    expect(setWords(deck, wordsAt(deck, '2-3', 'p')!, 'More\nwords').markdown).toBe('# A\r\n\r\nMore\r\nwords\r\n')
  })
})

describe('a paragraph as a point, and back', () => {
  const turn = (markdown: string, text: string) => {
    const next = listed(markdown, find(markdown, text))!
    // Where the words are said to be is where they are drawn.
    expect(drawn(next.markdown).map(each => each.words)).toContainEqual(expect.objectContaining({ kind: next.words.kind, from: next.words.from, to: next.words.to, text }))
    return next.markdown
  }

  it('starts a list, and ends it again with the same bytes', () => {
    const plain = '# A\n\nOne\ntwo\n\nThree\n'
    expect(turn(plain, 'One\ntwo')).toBe('# A\n\n- One\n  two\n\nThree\n')
    expect(turn(turn(plain, 'One\ntwo'), 'One\ntwo')).toBe(plain)
  })

  it('joins the points next to it, with their own sign', () => {
    expect(turn('* One\n\nTwo\n\n* Three\n', 'Two')).toBe('* One\n* Two\n* Three\n')
    expect(turn('Two\n\n+ Three', 'Two')).toBe('+ Two\n+ Three')
  })

  it('puts empty lines around words that leave a list, so that they are no part of the point before', () => {
    expect(turn('- One\n- Two\n- Three', 'Two')).toBe('- One\n\nTwo\n\n- Three')
    expect(turn('- One\n  - Two\n', 'Two')).toBe('- One\n\nTwo\n')
    expect(turn('1. One\r\n2. Two\r\n', 'Two')).toBe('1. One\r\n\r\nTwo\r\n')
  })

  it('parts the point from a table or a title right under the words', () => {
    expect(turn('Two\n| A | B |\n| - | - |\n| 1 | 2 |\n', 'Two')).toBe('- Two\n\n| A | B |\n| - | - |\n| 1 | 2 |\n')
    expect(turn('> Two\n> ## Three\n', 'Two')).toBe('> - Two\n>\n> ## Three\n')
  })

  it('stays in a quote', () => {
    expect(turn('> One\n>\n> Two\n', 'Two')).toBe('> One\n>\n> - Two\n')
    expect(turn('> - One\n> - Two\n', 'Two')).toBe('> - One\n>\n> Two\n')
  })

  it('leaves a title alone, and words that are not there', () => {
    expect(listed(DECK, find(DECK, 'Under'))).toBeUndefined()
    expect(listed('- ', { kind: 'item', from: 0, to: 1, text: '', lead: '- ' })).toBeUndefined()
  })
})

describe('bold and italic', () => {
  /** The words with `|` at the caret, or around what is chosen. */
  const mark = (said: string, sign: '**' | '*') => {
    const [a, b = '', c] = said.split('|') as [string, string, string | undefined]
    const next = c === undefined ? marked(a + b, a.length, a.length, sign) : marked(a + b + c, a.length, a.length + b.length, sign)
    const { text, from, to } = next
    return from === to ? `${text.slice(0, from)}|${text.slice(from)}` : `${text.slice(0, from)}|${text.slice(from, to)}|${text.slice(to)}`
  }

  it('marks what is chosen, and takes the mark off again', () => {
    expect(mark('The |kiln| is on', '**')).toBe('The |**kiln**| is on')
    expect(mark('The |**kiln**| is on', '**')).toBe('The |kiln| is on')
    expect(mark('The |**kiln**| is on', '*')).toBe('The |***kiln***| is on')
    expect(mark('The |***kiln***| is on', '**')).toBe('The |*kiln*| is on')
  })

  it('marks the word the caret is in, without the signs around it', () => {
    expect(mark('The (ki|ln), on', '**')).toBe('The (**ki|ln**), on')
    expect(mark('The (**ki|ln**), on', '**')).toBe('The (ki|ln), on')
    expect(mark('The kiln|', '*')).toBe('The *kiln|*')
  })

  it('makes room for words where there are none, and takes the room away again', () => {
    expect(mark('The | kiln', '**')).toBe('The **|** kiln')
    expect(mark('The **|** kiln', '**')).toBe('The | kiln')
    expect(mark('(|', '**')).toBe('(**|**')
  })
})
