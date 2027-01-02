import { describe, expect, it } from 'vitest'
import { lineChanges, lineTodos, linkedLine, linkText, todoLines, todoSource, typedOn } from './todolines'

const BASE = 'https://hypersona.test'
const isTodo = (href: string) => href.startsWith(`${BASE}/`) && !href.endsWith('#anna')
const garlic = `${BASE}/p/1/r/garlic`
const potatoes = `${BASE}/p/1/r/potatoes`

describe('to-do lines in a page', () => {
  it('reads plain and linked task lines, ticked or not, and skips code blocks', () => {
    const markdown = [
      '## Beds',
      `- [ ] [Plant the garlic](${garlic})`,
      `- [x] [Order seed potatoes](${potatoes})`,
      '- [ ] Clear the gutter on the shed',
      '- a plain bullet',
      '```',
      '- [ ] not a line in a code block',
      '```',
      `* [X] [Call Anna](${BASE}/p/1/r/people#anna)`,
    ].join('\n')
    expect(todoLines(markdown, isTodo)).toEqual([
      { line: 1, checked: false, text: 'Plant the garlic', iri: garlic },
      { line: 2, checked: true, text: 'Order seed potatoes', iri: potatoes },
      { line: 3, checked: false, text: 'Clear the gutter on the shed' },
      { line: 8, checked: true, text: `[Call Anna](${BASE}/p/1/r/people#anna)` },
    ])
    expect(lineTodos(markdown, isTodo)).toEqual([garlic, potatoes])
  })

  it('keeps a line with its to-do while its text is half renamed, and reads escaped brackets', () => {
    expect(todoLines(`- [ ] [Plant the](${garlic}) garlic now`, isTodo)).toEqual([{ line: 0, checked: false, text: 'Plant the garlic now', iri: garlic }])
    expect(todoLines(`- [ ] [Buy ${linkText('[two]')} barrels](${garlic})`, isTodo)[0]!.text).toBe('Buy [two] barrels')
    expect(linkText('a [b] \\ c')).toBe('a \\[b\\] \\\\ c')
  })

  it('says what the person changed: a new name or tick, a line gone, a line back', () => {
    const before = `- [ ] [Plant the garlic](${garlic})\n- [ ] [Order seed potatoes](${potatoes})\n`
    expect(lineChanges(before, `- [x] [Plant garlic](${garlic})\n`, isTodo)).toEqual({
      changed: [{ iri: garlic, text: 'Plant garlic', checked: true }],
      removed: [{ iri: potatoes, text: 'Order seed potatoes' }],
      added: [],
    })
    expect(lineChanges(`- [ ] [Plant the garlic](${garlic})\n`, before, isTodo)).toEqual({ changed: [], removed: [], added: [potatoes] })
    // A line moved elsewhere in the page is the same line.
    expect(lineChanges(before, `Intro\n\n- [ ] [Order seed potatoes](${potatoes})\n- [ ] [Plant the garlic](${garlic})\n`, isTodo)).toEqual({ changed: [], removed: [], added: [] })
  })
})

describe('linking a line on a page that is not open', () => {
  it('links the first line that says it and has no to-do yet', () => {
    const page = `- [ ] [Buy string](${garlic})\n\n\`\`\`\n- [ ] Buy string\n\`\`\`\n\n  * [x] Buy string  \n* [ ] Buy string\n`
    expect(linkedLine(page, { text: 'Buy string' }, potatoes, isTodo)).toEqual({ markdown: page.replace('  * [x] Buy string  ', `  * [x] [Buy string](${potatoes})`), checked: true })
    expect(linkedLine('- [ ] Buy \\[two] barrels', { text: 'Buy [two] barrels' }, garlic, isTodo)?.markdown).toBe(`- [ ] [Buy \\[two\\] barrels](${garlic})`)
    expect(linkedLine('Buy string', { text: 'Buy string' }, garlic, isTodo)).toBeUndefined()
    // A link to another page stays; the words around it go to the to-do. With bold over both, the to-do takes all of it.
    const budget = `${BASE}/p/1/r/page`
    const isPage = (href: string) => href === budget
    const says = (markdown: string) => linkedLine(`- [ ] ${markdown}`, { text: '', markdown }, garlic, href => isTodo(href) && !isPage(href), isPage)?.markdown
    expect(says(`Read [Budget](${budget}) first`)).toBe(`- [ ] [Read](${garlic}) [Budget](${budget}) [first](${garlic})`)
    expect(says(`**Read [Budget](${budget})** first`)).toBe(`- [ ] [**Read Budget** first](${garlic})`)
    // A line break in the line: its backslash stays out of the link, and one that is a word of the line stays in it.
    expect(linkedLine('- [ ] Milk\\\n  and eggs', { text: 'Milk', markdown: 'Milk\\' }, garlic, isTodo)?.markdown).toBe(`- [ ] [Milk](${garlic})\\\n  and eggs`)
    // With nothing before the break, the words below it are the line's.
    expect(linkedLine('- [ ] \\\n  Milk', { text: 'Milk' }, garlic, isTodo)?.markdown).toBe(`- [ ] \\\n  [Milk](${garlic})`)
    expect(todoLines(`- [ ] \\\n  [Milk](${garlic})\n- [ ] \\\n- [x] Eggs\n- [ ] \\`, isTodo)).toEqual([
      { line: 1, checked: false, text: 'Milk', iri: garlic },
      { line: 2, checked: false, text: '\\' },
      { line: 3, checked: true, text: 'Eggs' },
      { line: 4, checked: false, text: '\\' },
    ])
    expect(linkedLine('- [ ] C:\\\\', { text: 'C:\\', markdown: 'C:\\\\' }, garlic, isTodo)?.markdown).toBe(`- [ ] [C:\\\\](${garlic})`)
  })

  it('tells which lines say something else than before, or are ticked differently', () => {
    const before = `- [ ] [Plant the garlic](${garlic})\n- [ ] [Order potatoes](${potatoes})\n`
    expect(typedOn(before, before.replace('garlic]', 'garlic today]').replace('[ ] [Order', '[x] [Order'), isTodo)).toEqual({ names: new Set([garlic]), ticks: new Set([potatoes]) })
    expect(typedOn('', before, isTodo)).toEqual({ names: new Set(), ticks: new Set() })
  })

  it.each([
    ['bold', '**Order** the *garlic*', '**Order** the *garlic*'],
    ['code with brackets', 'Run `a[0]` and \\[b] ]', 'Run `a[0]` and \\[b\\] \\]'],
    ['longer code', '``a`]`` ]', '``a`]`` \\]'],
    ['a lone backtick', 'a ` [b', 'a ` \\[b'],
    ['signs', '50% \\~ #tag \\\\ back', '50% \\~ #tag \\\\ back'],
    ['links', 'See [the list](https://example.org/a) or <https://example.org/b>', 'See the list or https://example.org/b'],
  ])('finds a line with %s by its Markdown, and makes one link of it', (_what, markdown, link) => {
    const line = todoSource(`* [ ] ${markdown}\n`)!
    expect(line).toBe(markdown)
    const linked = linkedLine(`- [ ] ${markdown}\n`, { text: 'What the editor says', markdown: line }, garlic, isTodo)!
    expect(linked.markdown).toBe(`- [ ] [${link}](${garlic})\n`)
  })
})

describe('task line edge cases', () => {
  it('reads a task whose text is empty or padded', () => {
    expect(todoLines('- [ ]   Padded  ', () => false)).toEqual([{ line: 0, checked: false, text: 'Padded' }])
    expect(todoLines('- [x] ', () => false)).toEqual([{ line: 0, checked: true, text: '' }])
  })
})
