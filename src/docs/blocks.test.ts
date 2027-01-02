import { afterEach, describe, expect, it } from 'vitest'
import { Editor, defaultValueCtx, editorViewCtx, remarkStringifyOptionsCtx, rootCtx } from '@milkdown/kit/core'
import { commonmark } from '@milkdown/kit/preset/commonmark'
import { gfm } from '@milkdown/kit/preset/gfm'
import { history, undoCommand } from '@milkdown/kit/plugin/history'
import { callCommand, getMarkdown } from '@milkdown/kit/utils'
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state'
import type { Transaction } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import { calloutSchema, remarkCallouts } from './callout'
import { act, blockAt, follow, kindAt, lineUnder, turnTyped } from './blocks'
import type { BlockAction, TurnKind } from './blocks'
import { flip, openToggles, remarkToggles, toggleKeys, toggleSchema, toggleTitleSchema, toggleView, toggles } from './toggle'

let editor: Editor | undefined
afterEach(async () => {
  await editor?.destroy()
  editor = undefined
  document.body.replaceChildren()
})

/** Opens Markdown with the blocks of Folio Docs. */
async function open(markdown: string): Promise<EditorView> {
  await editor?.destroy()
  const root = document.createElement('div')
  document.body.append(root)
  editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root)
      ctx.set(defaultValueCtx, markdown)
      ctx.update(remarkStringifyOptionsCtx, options => ({ ...options, rule: '-' as const }))
    })
    .use(commonmark).use(gfm).use(remarkCallouts).use(calloutSchema)
    .use(remarkToggles).use(toggleTitleSchema).use(toggleSchema).use(toggleView).use(toggleKeys).use(toggles(() => []))
    .use(history)
    .create()
  return editor.ctx.get(editorViewCtx)
}
const text = () => editor!.action(getMarkdown())
/** Puts the caret at the start of these words, or `by` characters further. */
function caret(view: EditorView, words: string, by = 0) {
  let at = -1
  view.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isText && node.text!.includes(words)) at = pos + node.text!.indexOf(words)
    return at < 0
  })
  expect(at, words).toBeGreaterThan(0)
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at + by)))
}
/** Does an action on the block these words are in, and answers whether it could. */
function on(view: EditorView, words: string, action: BlockAction): boolean {
  caret(view, words)
  const tr = act(view.state, blockAt(view.state)!, action)
  if (tr !== undefined) view.dispatch(tr)
  view.state.doc.check()
  return tr !== undefined
}
const key = (view: EditorView, name: string, mod = false) => {
  const event = new KeyboardEvent('keydown', { key: name, ctrlKey: mod, bubbles: true, cancelable: true })
  return view.someProp('handleKeyDown', handle => handle(view, event)) === true
}
const TOGGLE = '<details>\n<summary>What to bring</summary>\n\nA towel.\n\n- soap\n- a comb\n\n</details>\n'

describe('a toggle is <details> in the file', () => {
  it.each([
    ['a toggle', TOGGLE],
    ['an empty one', '<details>\n<summary>Later</summary>\n\n</details>\n'],
    ['one that starts open', TOGGLE.replace('<details>', '<details open>')],
    ['signs in its name', '<details>\n<summary>Bread &amp; butter &lt;3</summary>\n\nYes.\n\n</details>\n'],
    ['one in another', `<details>\n<summary>Trip</summary>\n\nBefore.\n\n${TOGGLE}\nAfter.\n\n</details>\n`],
    ['one in a quote', '> <details>\n> <summary>Said</summary>\n>\n> Words.\n>\n> </details>\n'],
    ['text around it', `# Page\n\nBefore.\n\n${TOGGLE}\nAfter.\n`],
  ])('reads and writes %s the same', async (_, markdown) => {
    const view = await open(markdown)
    expect(view.dom.querySelectorAll('.toggle').length).toBe((markdown.match(/<details/g) ?? []).length)
    expect(text()).toBe(markdown)
  })

  it.each([
    ['a name with a tag in it', '<details>\n<summary>What <b>to</b> bring</summary>\n\nA towel.\n\n</details>\n'],
    ['another sign in its name', '<details>\n<summary>Caf&eacute;</summary>\n\nA towel.\n\n</details>\n'],
    ['one that never ends', '<details>\n<summary>What</summary>\n\nA towel.\n'],
    ['an end without a start', 'A towel.\n\n</details>\n'],
    ['one written on one line', '<details><summary>What</summary>A towel.</details>\n'],
  ])('leaves %s as it is', async (_, markdown) => {
    const view = await open(markdown)
    expect(view.dom.querySelector('.toggle')).toBeNull()
    expect(text()).toBe(markdown)
  })

  it('keeps one in a list whole, also in a list without empty lines', async () => {
    const view = await open('- Pack\n- Go\n')
    on(view, 'Go', 'copy')
    const { schema } = view.state
    caret(view, 'Pack')
    const { $from } = view.state.selection
    const toggle = schema.nodes.toggle!.create(null, [schema.nodes.toggle_title!.create(null, schema.text('Bag')), schema.nodes.paragraph!.create(null, schema.text('Red.'))])
    view.dispatch(view.state.tr.insert($from.after(), toggle))
    const written = text()
    const again = await open(written)
    expect(again.dom.querySelectorAll('li .toggle').length).toBe(1)
    expect(again.dom.querySelector('li .toggle')!.textContent).toBe('BagRed.')
    expect(text()).toBe(written)
  })
})

describe('opening and closing a toggle', () => {
  it('is closed when the page opens, opens with its arrow, and changes nothing in the file', async () => {
    const view = await open(`Before.\n\n${TOGGLE}`)
    const toggle = () => view.dom.querySelector('.toggle')!
    const arrow = toggle().querySelector('button')!
    expect(toggle().classList.contains('open')).toBe(false)
    expect(arrow.getAttribute('aria-expanded')).toBe('false')
    arrow.click()
    expect(toggle().classList.contains('open')).toBe(true)
    expect(arrow.getAttribute('aria-expanded')).toBe('true')
    expect(text()).toBe(`Before.\n\n${TOGGLE}`)
    // It stays open while the page above it changes, also when a save from elsewhere writes it anew.
    on(view, 'Before', 'delete')
    expect(toggle().classList.contains('open')).toBe(true)
    const { schema, doc } = view.state
    const words = schema.nodes.paragraph!.create(null, schema.text('More.'))
    const anew = doc.child(0).copy(doc.child(0).content.addToEnd(words))
    view.dispatch(view.state.tr.replaceWith(0, doc.child(0).nodeSize, [words, anew]))
    expect(toggle().textContent).toContain('More.')
    expect(toggle().classList.contains('open')).toBe(true)
    // Which of two with one name it was, nobody knows.
    view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, [anew, anew]))
    expect(openToggles(view.state)).toEqual([])
  })

  it('shows what the caret is in, and closing it puts the caret on the name', async () => {
    const view = await open(TOGGLE)
    caret(view, 'towel')
    const toggle = view.dom.querySelector('.toggle')!
    expect(toggle.classList.contains('open')).toBe(true)
    toggle.querySelector('button')!.click()
    expect(toggle.classList.contains('open')).toBe(false)
    expect(view.state.selection.$from.parent.type.name).toBe('toggle_title')
  })

  it('Cmd or Ctrl and Enter opens and closes it', async () => {
    const view = await open(TOGGLE)
    caret(view, 'What')
    expect(key(view, 'Enter', true)).toBe(true)
    expect(openToggles(view.state)).toEqual([0])
    key(view, 'Enter', true)
    expect(openToggles(view.state)).toEqual([])
  })
})

describe('typing in a toggle', () => {
  it('Enter on the name goes to a new line inside when it is open, and under it when it is closed', async () => {
    const view = await open(TOGGLE)
    caret(view, 'bring', 5)
    key(view, 'Enter')
    view.dispatch(view.state.tr.insertText('Under it.'))
    expect(text()).toBe(`${TOGGLE}\nUnder it.\n`)
    flip(0, true)(view.state, view.dispatch)
    caret(view, 'bring', 5)
    key(view, 'Enter')
    view.dispatch(view.state.tr.insertText('First.'))
    expect(text()).toContain('</summary>\n\nFirst.\n\nA towel.')
  })

  it('Enter in the middle of the name takes the rest inside', async () => {
    const view = await open(TOGGLE)
    caret(view, 'What', 5)
    key(view, 'Enter')
    expect(text()).toContain('<summary>What </summary>\n\nto bring\n\nA towel.')
    expect(view.state.selection.$from.parent.textContent).toBe('to bring')
    expect(view.dom.querySelector('.toggle')!.classList.contains('open')).toBe(true)
  })

  it('Enter on an empty last line leaves the toggle', async () => {
    const view = await open('<details>\n<summary>A</summary>\n\nB\n\n</details>\n')
    caret(view, 'B', 1)
    const { $from } = view.state.selection
    const tr = view.state.tr.insert($from.after(), view.state.schema.nodes.paragraph!.create())
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc, $from.after() + 1)))
    key(view, 'Enter')
    view.dispatch(view.state.tr.insertText('C'))
    expect(text()).toBe('<details>\n<summary>A</summary>\n\nB\n\n</details>\n\nC\n')
    // Also from the only line of an empty one.
    const empty = await open('<details>\n<summary>A</summary>\n\n</details>\n')
    empty.dispatch(empty.state.tr.setSelection(TextSelection.create(empty.state.doc, 5)))
    key(empty, 'Enter')
    empty.dispatch(empty.state.tr.insertText('C'))
    expect(text()).toBe('<details>\n<summary>A</summary>\n\n</details>\n\nC\n')
  })

  it.each(['Delete', 'Mod-Delete'])('%s at the end of the name keeps the line inside, with its link and picture', async (name) => {
    const inside = 'see [the map](https://map.example/rome) and ![roof](https://map.example/roof.png)'
    const view = await open(`<details>\n<summary>Trip</summary>\n\n${inside}\n\n</details>\n`)
    const before = text()
    caret(view, 'Trip', 4)
    const press = () => key(view, 'Delete', name === 'Mod-Delete')
    expect(press()).toBe(true)
    flip(0)(view.state, view.dispatch)
    expect(press()).toBe(true)
    expect(text()).toBe(before)
    caret(view, 'Trip', 3)
    expect(press()).toBe(false)
  })

  it('leaves the keys of the browser alone: Ctrl H is a Backspace on a Mac only', async () => {
    const view = await open(TOGGLE)
    caret(view, 'What')
    expect(key(view, 'h', true)).toBe(false)
    expect(view.dom.querySelector('.toggle')).not.toBeNull()
  })

  it('Delete at the end of the name takes out an empty line under it that shows', async () => {
    const view = await open('<details>\n<summary>Trip</summary>\n\nOne\n\nTwo\n\n</details>\n')
    caret(view, 'One')
    view.dispatch(view.state.tr.delete(view.state.selection.from, view.state.selection.from + 3))
    caret(view, 'Trip', 4)
    key(view, 'Delete')
    expect(view.state.doc.child(0).childCount).toBe(3)
    flip(0)(view.state, view.dispatch)
    key(view, 'Delete')
    expect(view.state.doc.child(0).childCount).toBe(2)
    expect(view.state.selection.$from.parent.type.name).toBe('toggle_title')
  })

  it('a deletion from the name into the line inside keeps the link and the picture after it', async () => {
    const view = await open('<details>\n<summary>Trip</summary>\n\nsee [the map](https://map.example/rome) ![roof](https://map.example/roof.png)\n\n</details>\n')
    caret(view, 'Trip', 2)
    const { from } = view.state.selection
    caret(view, 'see', 2)
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, view.state.selection.from)).deleteSelection())
    expect(text()).toContain('(https://map.example/rome)')
    expect(text()).toContain('![roof]')
  })

  it('Backspace before the name keeps the words as text, and before the first line goes to the name', async () => {
    const view = await open(TOGGLE)
    caret(view, 'A towel')
    key(view, 'Backspace')
    expect(view.state.selection.$from.parent.textContent).toBe('What to bring')
    expect(text()).toBe(TOGGLE)
    caret(view, 'What')
    key(view, 'Backspace')
    expect(text()).toMatch(/^What to bring\n\nA towel\.\n\n[-*] soap\n[-*] a comb\n$/)
  })
})

describe('the block the menu is for', () => {
  it('is the item of a list, and the whole quote, callout, toggle or table', async () => {
    const view = await open(`Text.\n\n# Head\n\n- [ ] tick\n\n1. first\n\n> said\n\n> [!TIP]\n> dry\n\n| cell |\n| --- |\n| x |\n\n${TOGGLE}`)
    const kind = (words: string) => {
      caret(view, words)
      return kindAt(view.state.doc, blockAt(view.state)!)
    }
    expect(['Text', 'Head', 'tick', 'first', 'said', 'dry', 'What', 'towel'].map(kind)).toEqual(['text', 'h1', 'todo', 'ordered', 'quote', 'callout', 'toggle', 'text'])
    expect(kind('cell')).toBeUndefined()
    expect(view.state.doc.nodeAt(blockAt(view.state)!)!.type.name).toBe('table')
  })
})

describe('copy, move and delete', () => {
  it('copies a block under itself, with the caret in the copy', async () => {
    const view = await open('A\n\nB\n')
    on(view, 'A', 'copy')
    view.dispatch(view.state.tr.insertText('Second '))
    expect(text()).toBe('A\n\nSecond A\n\nB\n')
  })

  it('moves a block past the one beside it, with the caret still in it, and not past the ends', async () => {
    const view = await open(`A\n\n${TOGGLE}\nB\n`)
    expect(on(view, 'A', 'up')).toBe(false)
    expect(on(view, 'B', 'down')).toBe(false)
    expect(on(view, 'B', 'up')).toBe(true)
    expect(view.state.selection.$from.parent.textContent).toBe('B')
    expect(text()).toBe(`A\n\nB\n\n${TOGGLE}`)
    editor!.action(callCommand(undoCommand.key))
    expect(text()).toBe(`A\n\n${TOGGLE}\nB\n`)
  })

  it('keeps toggles that change places open or closed as they were', async () => {
    const two = '<details>\n<summary>One</summary>\n\n1\n\n</details>\n\n<details>\n<summary>Two</summary>\n\n2\n\n</details>\n'
    for (const [words, way] of [['Two', 'up'], ['One', 'down']] as const) {
      const view = await open(two)
      view.dom.querySelector<HTMLElement>('.toggle button')!.click()
      on(view, words, way)
      expect([...view.dom.querySelectorAll('.toggle')].map(each => [each.querySelector('summary')!.textContent, each.classList.contains('open')])).toEqual([['Two', false], ['One', true]])
    }
  })

  it('moves an item in its list, and a list with one item as a whole', async () => {
    const view = await open('A\n\n- one\n- two\n')
    on(view, 'two', 'up')
    expect(text()).toMatch(/^A\n\n([-*]) two\n\1 one\n$/)
    expect(on(view, 'two', 'up')).toBe(false)
    const single = await open('A\n\n- one\n')
    on(single, 'one', 'up')
    expect(text()).toMatch(/^[-*] one\n\nA\n$/)
  })

  it('never moves a block over the name of a toggle', async () => {
    const view = await open(TOGGLE)
    expect(on(view, 'A towel', 'up')).toBe(false)
    expect(on(view, 'A towel', 'down')).toBe(true)
  })

  it('deletes a block with what held only it, and leaves an empty line where one has to be', async () => {
    const view = await open('A\n\n- one\n')
    on(view, 'one', 'delete')
    expect(text()).toBe('A\n')
    on(view, 'A', 'delete')
    expect(view.state.doc.childCount).toBe(1)
    expect(view.state.doc.textContent).toBe('')
    const toggle = await open('<details>\n<summary>A</summary>\n\nB\n\n</details>\n')
    on(toggle, 'B', 'delete')
    expect(text()).toBe('<details>\n<summary>A</summary>\n\n</details>\n')
  })

  it('works on a block that was selected by its grip', async () => {
    const view = await open('A\n\n---\n\nB\n')
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 3)))
    expect(blockAt(view.state)).toBe(3)
    view.dispatch(act(view.state, 3, 'delete')!)
    expect(text()).toBe('A\n\nB\n')
  })
})

describe('turn into', () => {
  const KINDS: TurnKind[] = ['text', 'h1', 'h2', 'h3', 'bullet', 'ordered', 'todo', 'quote', 'codeblock', 'callout', 'toggle']

  it('makes every kind from every kind, and keeps the words', async () => {
    const view = await open('Start.\n\nWords here\n\nEnd.\n')
    for (const from of KINDS) {
      for (const to of KINDS) {
        const now = () => kindAt(view.state.doc, blockAt(view.state)!)
        on(view, 'Words here', { turn: from })
        expect(now()).toBe(from)
        expect(on(view, 'Words here', { turn: to })).toBe(from !== to)
        expect([from, to, now()]).toEqual([from, to, to])
        expect(view.state.doc.textContent).toBe('Start.Words hereEnd.')
        expect(view.state.doc.childCount).toBe(3)
      }
    }
  })

  it('takes one item out of its list, and the others stay lists', async () => {
    const view = await open('1. one\n2. two\n3. three\n')
    on(view, 'two', { turn: 'h2' })
    expect(text()).toBe('1. one\n\n## two\n\n2. three\n')
    on(view, 'two', { turn: 'ordered' })
    expect(view.state.doc.childCount).toBe(1)
    expect(view.state.selection.$from.parent.textContent).toBe('two')
    expect(text().replaceAll('\n\n', '\n')).toBe('1. one\n2. two\n3. three\n')
  })

  it('makes an item of a list a line to tick without leaving the list', async () => {
    const view = await open('- one\n- two\n')
    on(view, 'two', { turn: 'todo' })
    expect(text()).toMatch(/^([-*]) one\n\1 \[ \] two\n$/)
    on(view, 'two', { turn: 'bullet' })
    expect(text()).toMatch(/^([-*]) one\n\1 two\n$/)
  })

  it('keeps what is under the first line', async () => {
    const view = await open('> [!TIP]\n> First\n>\n> - a\n> - b\n')
    on(view, 'First', { turn: 'toggle' })
    expect(text()).toMatch(/^<details>\n<summary>First<\/summary>\n\n([-*]) a\n\1 b\n\n<\/details>\n$/)
    expect(view.dom.querySelector('.toggle')!.classList.contains('open')).toBe(true)
    on(view, 'First', { turn: 'todo' })
    expect(view.state.doc.textContent).toBe('Firstab')
  })

  it('loses no link and no picture', async () => {
    const view = await open('See [the plan](https://example.org/plan) today\n\nLook ![a hill](https://example.org/hill.png) there\n')
    on(view, 'See', { turn: 'toggle' })
    expect(text()).toContain('<summary></summary>\n\nSee [the plan](https://example.org/plan) today')
    expect(on(view, 'Look', { turn: 'codeblock' })).toBe(false)
    expect(on(view, 'See', { turn: 'codeblock' })).toBe(false)
    on(view, 'Look', { turn: 'quote' })
    expect(text()).toContain('> Look ![a hill](https://example.org/hill.png) there')
  })
})

describe('the block of an open menu, while the page changes elsewhere', () => {
  /** Where the second of three blocks is after the change, by its words. */
  async function after(change: (view: EditorView, at: number) => Transaction): Promise<string | undefined> {
    const view = await open('One\n\nTwo\n\nThree\n')
    const at = view.state.doc.child(0).nodeSize
    const before = view.state.doc
    const tr = change(view, at)
    const now = follow(before, at, tr)
    return now === undefined ? undefined : tr.doc.nodeAt(now)!.textContent
  }
  const line = (view: EditorView, words: string) => view.state.schema.nodes.paragraph!.create(null, view.state.schema.text(words))

  it('is the same block when one is put in above it, or takes its start along', async () => {
    expect(await after(view => view.state.tr.insert(0, line(view, 'New')))).toBe('Two')
    expect(await after((view, at) => view.state.tr.insert(at, line(view, 'New')))).toBe('Two')
    // The words "New" and a new paragraph after them, from inside the block: its start is the start of the new one now.
    expect(await after((view, at) => view.state.tr.insertText('New', at + 1).split(at + 4))).toBe('Two')
  })

  it('is the one written again elsewhere, unless there are two of them', async () => {
    const again = (...words: string[]) => (view: EditorView, at: number) =>
      view.state.tr.insert(view.state.doc.content.size, words.map(each => line(view, each))).delete(at, at + 5)
    expect(await after(again('Two'))).toBe('Two')
    expect(await after(again('Two', 'Two'))).toBeUndefined()
  })

  it('is none when it is gone or says something else', async () => {
    expect(await after((view, at) => view.state.tr.delete(at, at + 5))).toBeUndefined()
    expect(await after((view, at) => view.state.tr.insertText('x', at + 1))).toBeUndefined()
    expect(await after(view => view.state.tr.replaceWith(0, view.state.doc.content.size, line(view, 'Other')))).toBeUndefined()
  })
})

describe('the keys above the keyboard of a phone', () => {
  const turn = (view: EditorView, kind: TurnKind) => {
    const tr = turnTyped(view.state, kind)
    if (tr !== undefined) view.dispatch(tr)
    view.state.doc.check()
    return tr !== undefined
  }
  /** What stands before the caret in its line. */
  const before = (view: EditorView) => {
    const { $from } = view.state.selection
    return $from.parent.textBetween(0, $from.parentOffset)
  }

  it.each<TurnKind>(['text', 'bullet', 'callout'])('keeps the caret in its line when a block of code becomes another kind (%s)', async (kind) => {
    const view = await open('Before\n\n```\nsow the beans\n\nwater the beans\nweed\n```\n\nAfter')
    caret(view, 'water the beans', 7)
    expect(before(view)).toBe('sow the beans\n\nwater t')
    expect(turn(view, kind)).toBe(true)
    expect(before(view)).toBe('water t')
  })

  it.each<[TurnKind, string]>([
    ['h2', '## Water the beans'],
    ['todo', '* [ ] Water the beans'],
    ['ordered', '1. Water the beans'],
    ['quote', '> Water the beans'],
    ['callout', '> [!NOTE]\n>\n> Water the beans'],
    ['toggle', '<summary>Water the beans</summary>'],
    ['codeblock', '```\nWater the beans\n```'],
  ])('make the line another kind (%s), with the caret where it was, and text again', async (kind, markdown) => {
    const view = await open('Before\n\nWater the beans\n\nAfter')
    caret(view, 'beans', 2)
    expect(turn(view, kind)).toBe(true)
    expect(text()).toContain(markdown)
    expect(before(view)).toBe('Water the be')
    expect(kindAt(view.state.doc, blockAt(view.state)!)).toBe(kind)
    expect(turn(view, 'text')).toBe(true)
    expect(text().trim()).toBe('Before\n\nWater the beans\n\nAfter')
    expect(before(view)).toBe('Water the be')
  })

  it('change every line that is chosen, in one step to take back', async () => {
    const view = await open('One\n\nTwo\n\nThree\n\nFour')
    caret(view, 'One', 1)
    const from = view.state.selection.from
    caret(view, 'Three', 2)
    const to = view.state.selection.to
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)))
    expect(turn(view, 'todo')).toBe(true)
    expect(text().trim()).toBe('* [ ] One\n* [ ] Two\n* [ ] Three\n\nFour')
    const { from: start, to: end } = view.state.selection
    expect(view.state.doc.textBetween(start, end, ' ')).toBe('ne Two Th')
    editor!.action(callCommand(undoCommand.key))
    expect(text().trim()).toBe('One\n\nTwo\n\nThree\n\nFour')
  })

  it('make every chosen line a toggle that is open', async () => {
    const view = await open('One\n\nTwo')
    caret(view, 'One')
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, view.state.doc.content.size - 1)))
    expect(turn(view, 'toggle')).toBe(true)
    expect(openToggles(view.state)).toHaveLength(2)
  })

  it('leave a table as it is', async () => {
    const view = await open('| a | b |\n| - | - |\n| c | d |')
    caret(view, 'c')
    expect(turn(view, 'h2')).toBe(false)
  })

  it.each([
    ['the line', 'One\n\nTwo', 'One', 1],
    ['the whole list', '* One\n* More\n\nTwo', 'One', 1],
    ['the whole table', '| One | b |\n| - | - |\n| c | d |\n\nTwo', 'One', 1],
    ['the toggle, from its name', '<details>\n<summary>One</summary>\n\nIn it\n\n</details>\n\nTwo', 'One', 1],
  ])('put a new block under %s', async (_, markdown, words, index) => {
    const view = await open(markdown)
    caret(view, words)
    view.dispatch(lineUnder(view.state)!)
    const { $from } = view.state.selection
    expect([$from.depth, $from.parent.type.name, $from.parent.content.size, $from.index(0)]).toEqual([1, 'paragraph', 0, index])
  })

  it('put a new block in the callout or the toggle the line is in', async () => {
    const view = await open('<details>\n<summary>Name</summary>\n\nIn it\n\n</details>')
    caret(view, 'In it')
    view.dispatch(lineUnder(view.state)!)
    expect(view.state.selection.$from.node(1).type.name).toBe('toggle')
  })

  it('use the empty line the caret is on, but not an empty cell of a table', async () => {
    const empty = await open('')
    expect(lineUnder(empty.state)).toBeUndefined()
    const table = await open('|  | b |\n| - | - |\n| c | d |')
    table.dispatch(table.state.tr.setSelection(TextSelection.near(table.state.doc.resolve(3))))
    expect(table.state.selection.$from.parent.content.size).toBe(0)
    expect(lineUnder(table.state)).toBeDefined()
  })
})
