import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Editor, defaultValueCtx, editorViewCtx, editorViewOptionsCtx, rootCtx } from '@milkdown/kit/core'
import { commonmark } from '@milkdown/kit/preset/commonmark'
import { getMarkdown } from '@milkdown/kit/utils'
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state'
import type { EditorState } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import { drawingKeys, drawingView, drawings, saying } from './drawing'
import { NotFinished, arrived } from './mermaid'
import type * as Mermaid from './mermaid'

// What makes the drawing is tried in mermaid.test.ts; here it answers at once, or not at all.
const library = vi.hoisted(() => ({ online: true }))
vi.mock('./mermaid', async (original) => {
  const real = await original<typeof Mermaid>()
  return {
    ...real,
    drawn: () => undefined,
    draw: async (code: string) => {
      if (!library.online) throw new TypeError('no network')
      if (code.includes('wrong')) throw new real.NotFinished(2)
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.textContent = `drawing of ${code}`
      return { svg, width: 300, height: 100 }
    },
  }
})

let editor: Editor | undefined
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    readonly tell: () => void
    constructor(tell: () => void) { this.tell = tell }
    observe() { queueMicrotask(this.tell) }
    disconnect() {}
  })
})
afterEach(async () => {
  await editor?.destroy()
  editor = undefined
  library.online = true
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

const CODE = 'flowchart LR\n  A --> B'
const PAGE = `Before.\n\n\`\`\`mermaid\n${CODE}\n\`\`\`\n\nAfter.\n`

async function page(markdown = PAGE, { readOnly = false, marked = () => [] as number[] }: { readOnly?: boolean, marked?: (state: EditorState) => number[] } = {}): Promise<EditorView> {
  const root = document.createElement('div')
  root.className = 'page-editor'
  document.body.append(root)
  editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root)
      ctx.set(defaultValueCtx, markdown)
      ctx.update(editorViewOptionsCtx, options => ({ ...options, editable: () => !readOnly }))
    })
    .use(commonmark).use(drawingView).use(drawingKeys).use(drawings(marked)).create()
  const view = editor.ctx.get(editorViewCtx)
  // Without a layout the caret is at the end of its line when it says so.
  view.endOfTextblock = (way) => {
    const { $from } = view.state.selection
    return way === 'up' || way === 'left' ? $from.parentOffset === 0 : $from.parentOffset === $from.parent.content.size
  }
  return view
}
const frame = () => document.querySelector<HTMLElement>('.drawing')!
const picture = () => frame().querySelector('.drawing-see')!.shadowRoot?.textContent
const said = () => frame().querySelector('.drawing-say')!.textContent
const press = (view: EditorView, key: string, held: KeyboardEventInit = {}) => view.someProp('handleKeyDown', handle => handle(view, new KeyboardEvent('keydown', { key, ...held })) || undefined) === true
const chosen = (view: EditorView) => view.state.selection instanceof NodeSelection && view.state.selection.node.textContent
const button = (name: string) => frame().querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!
/** Puts the caret in the block with these words, at its start or its end. */
function caret(view: EditorView, words: string, end = false) {
  let at = 0
  view.state.doc.descendants((node, pos) => { if (node.isTextblock && node.textContent.includes(words)) at = pos + 1 + (end ? node.content.size : 0) })
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)))
}
const openNow = () => frame().classList.contains('editing')

describe('A block of mermaid code', () => {
  it('shows as a drawing, and the page keeps its code', async () => {
    await page()
    await vi.waitFor(() => expect(picture()).toBe(`drawing of ${CODE}`))
    expect(frame().dataset.state).toBe('drawn')
    expect(openNow()).toBe(false)
    expect(editor!.action(getMarkdown())).toBe(PAGE)
  })

  it('leaves other code as it is', async () => {
    const view = await page('```js\nlet a\n```\n\n```\nplain\n```\n')
    const [js, plain] = document.querySelectorAll('pre')
    expect(document.querySelector('.drawing')).toBeNull()
    expect(js!.dataset.language).toBe('js')
    expect(plain!.dataset.language).toBeUndefined()
    view.dispatch(view.state.tr.setNodeAttribute(0, 'language', 'ts'))
    expect(document.querySelector('pre')!.dataset.language).toBe('ts')
    view.dispatch(view.state.tr.setNodeAttribute(0, 'language', 'mermaid'))
    expect(frame()).not.toBeNull()
    view.dispatch(view.state.tr.setNodeAttribute(0, 'language', ''))
    expect(document.querySelector('.drawing')).toBeNull()
  })

  it('opens its code with Edit, draws it again, and closes with Done', async () => {
    const view = await page()
    await vi.waitFor(() => expect(frame().dataset.state).toBe('drawn'))
    button('Edit').click()
    expect(openNow()).toBe(true)
    view.dispatch(view.state.tr.insertText('\n  B --> C'))
    await vi.waitFor(() => expect(picture()).toContain('B --> C'))
    expect([...frame().querySelectorAll('.drawing-numbers span')].map(each => each.textContent)).toEqual(['1', '2', '3'])
    button('Done').click()
    expect(openNow()).toBe(false)
    expect(view.state.selection.$from.parent.textContent).toBe('After.')
  })

  it('keeps the drawing from before a line that is not finished, and says which line', async () => {
    const view = await page()
    await vi.waitFor(() => expect(frame().dataset.state).toBe('drawn'))
    button('Edit').click()
    view.dispatch(view.state.tr.insertText(' wrong'))
    await vi.waitFor(() => expect(said()).toBe('Line 2 is not finished, so this is the drawing from before it.'))
    expect(picture()).toBe(`drawing of ${CODE}`)
    view.dispatch(view.state.tr.delete(view.state.selection.from - 6, view.state.selection.from))
    await vi.waitFor(() => expect(said()).toBe(''))
  })

  it('shows its code where no drawing can be made of it', async () => {
    await page(PAGE.replace('B\n', 'B wrong\n'))
    await vi.waitFor(() => expect(frame().dataset.state).toBe('code'))
    expect(said()).toBe('Line 2 is not finished.')
  })

  it('shows its code without a network, and the drawing once there is one', async () => {
    library.online = false
    await page()
    await vi.waitFor(() => expect(frame().dataset.state).toBe('code'))
    expect(said()).toBe('')
    library.online = true
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(picture()).toBe(`drawing of ${CODE}`))
  })

  it('without a word in it shows its empty code', async () => {
    await page('```mermaid\n```\n')
    await vi.waitFor(() => expect(frame().dataset.state).toBe('code'))
    expect(said()).toBe('')
  })

  it('stays closed on a page that begins with it, until the person is in the page', async () => {
    const view = await page(PAGE.replace('Before.\n\n', ''))
    view.dispatch(view.state.tr.insertText(' Done.', view.state.doc.content.size - 1))
    expect(openNow()).toBe(false)
    view.dom.dispatchEvent(new FocusEvent('focus'))
    expect(openNow()).toBe(true)
  })

  it('in a page that is only read has no Edit', async () => {
    await page(PAGE, { readOnly: true })
    expect(button('Edit')).toBeNull()
    expect(button('Larger')).not.toBeNull()
  })

  it('shows its code under the drawing where an agent suggests a change in it', async () => {
    await page(PAGE, { marked: () => [12] })
    expect(frame().classList.contains('with-code')).toBe(true)
    expect(openNow()).toBe(false)
  })

  it('opens larger over the window, and closes again', async () => {
    await page()
    await vi.waitFor(() => expect(frame().dataset.state).toBe('drawn'))
    button('Larger').click()
    const large = document.querySelector('dialog')!
    expect(large.querySelector('.drawing-see')!.shadowRoot!.textContent).toBe(`drawing of ${CODE}`)
    large.querySelector('button')!.click()
    await vi.waitFor(() => expect(document.querySelector('dialog')).toBeNull())
    expect(picture()).toBe(`drawing of ${CODE}`)
  })
})

describe('The keys beside a drawing', () => {
  it('go into its code with an arrow from the line above and under it', async () => {
    const view = await page()
    for (const [words, end, key, at] of [['Before', true, 'ArrowDown', 0], ['Before', true, 'ArrowRight', 0], ['After', false, 'ArrowUp', CODE.length], ['After', false, 'ArrowLeft', CODE.length]] as const) {
      caret(view, words, end)
      expect(openNow()).toBe(false)
      expect(press(view, key)).toBe(true)
      expect(openNow()).toBe(true)
      expect(view.state.selection.$from.parentOffset).toBe(at)
    }
  })

  it('leave it alone from anywhere else', async () => {
    const view = await page('Before.\n\nBetween.\n\n```mermaid\nA\n```\n')
    caret(view, 'Before', true)
    expect(press(view, 'ArrowDown')).toBe(false)
    caret(view, 'Between')
    for (const key of ['ArrowRight', 'Delete']) expect(press(view, key)).toBe(false)
  })

  it('Backspace and Delete choose the drawing first, and do not put the line in its code', async () => {
    const view = await page()
    for (const [words, end, key] of [['After', false, 'Backspace'], ['Before', true, 'Delete']] as const) {
      caret(view, words, end)
      expect(press(view, key)).toBe(true)
      expect((view.state.selection as NodeSelection).node.textContent).toBe(CODE)
      expect(editor!.action(getMarkdown())).toBe(PAGE)
    }
    view.dispatch(view.state.tr.deleteSelection())
    expect(editor!.action(getMarkdown())).toBe('Before.\n\nAfter.\n')
  })

  it('do so with whatever is held down beside them', async () => {
    const view = await page()
    for (const held of [{ shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }, { ctrlKey: true, shiftKey: true }]) {
      for (const [words, end, key] of [['After', false, 'Backspace'], ['Before', true, 'Delete']] as const) {
        caret(view, words, end)
        expect(press(view, key, held)).toBe(true)
        expect(chosen(view)).toBe(CODE)
      }
    }
  })

  const inside = CODE.replace('\n', '\n  ')
  it.each([
    ['the last line of a list', `- One\n- Above\n\n\`\`\`mermaid\n${CODE}\n\`\`\`\n`, 'Above', true, 'Delete'],
    ['the last line of a quote', `> Above\n\n\`\`\`mermaid\n${CODE}\n\`\`\`\n`, 'Above', true, 'Delete'],
    ['the line under a list that ends with one', `- One\n\n  \`\`\`mermaid\n  ${inside}\n  \`\`\`\n\nUnder\n`, 'Under', false, 'Backspace'],
    ['the item under an item that ends with one', `- One\n\n  \`\`\`mermaid\n  ${inside}\n  \`\`\`\n\n- Under\n`, 'Under', false, 'Backspace'],
    ['the first line of a quote under one', `\`\`\`mermaid\n${CODE}\n\`\`\`\n\n> Under\n`, 'Under', false, 'Backspace'],
  ])('choose the drawing from %s', async (_, markdown, words, end, key) => {
    const view = await page(markdown)
    const before = editor!.action(getMarkdown())
    caret(view, words, end)
    expect(press(view, key)).toBe(true)
    expect(chosen(view)).toBe(CODE)
    expect(editor!.action(getMarkdown())).toBe(before)
  })

  it('take the first line of a list under one out of the list first', async () => {
    const view = await page(`\`\`\`mermaid\n${CODE}\n\`\`\`\n\n- Under\n- Last\n`)
    caret(view, 'Under')
    press(view, 'Backspace')
    expect(editor!.action(getMarkdown())).toBe(`\`\`\`mermaid\n${CODE}\n\`\`\`\n\nUnder\n\n- Last\n`)
    press(view, 'Backspace')
    expect(chosen(view)).toBe(CODE)
  })

  it('go from one drawing to the next as a whole, and never take a letter of its code', async () => {
    const view = await page(`Before.\n\n\`\`\`mermaid\nA\n\`\`\`\n\n\`\`\`mermaid\nB\n\`\`\`\n\nAfter.\n`)
    caret(view, 'B')
    press(view, 'Backspace')
    expect(chosen(view)).toBe('A')
    press(view, 'Delete')
    expect(chosen(view)).toBe('B')
    press(view, 'Delete')
    expect(editor!.action(getMarkdown())).toBe('Before.\n\nAfter.\n')
  })

  it('Escape goes to the line under it', async () => {
    const view = await page()
    caret(view, 'flowchart')
    expect(press(view, 'Escape')).toBe(true)
    expect(view.state.selection.$from.parent.textContent).toBe('After.')
    expect(press(view, 'Escape')).toBe(false)
  })

  it.each([['the end of the page', ''], ['a list', '\n- One\n'], ['a divider', '\n***\n'], ['another drawing', '\n```mermaid\nB\n```\n']])('Escape makes a line for what is typed next before %s', async (_, after) => {
    const start = PAGE.replace('\nAfter.\n', '')
    const view = await page(start + after)
    caret(view, 'flowchart')
    expect(press(view, 'Escape')).toBe(true)
    expect(document.querySelector('.drawing.editing')).toBeNull()
    view.dispatch(view.state.tr.insertText('Next.'))
    expect(editor!.action(getMarkdown())).toBe(`${start}\nNext.\n${after}`)
  })

  it('Done at the end of the page closes the code and leaves the page as it is', async () => {
    const markdown = PAGE.replace('\nAfter.\n', '')
    const view = await page(markdown)
    caret(view, 'flowchart')
    button('Done').click()
    expect(openNow()).toBe(false)
    expect(view.state.doc.childCount).toBe(2)
    expect(editor!.action(getMarkdown())).toBe(markdown)
  })
})

it('a drawing in a selection of more than it shows that it is in it', async () => {
  const view = await page()
  const select = (from: number, to: number) => view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)))
  select(1, view.state.doc.content.size - 1)
  expect(frame().classList.contains('chosen')).toBe(true)
  select(1, 4)
  expect(frame().classList.contains('chosen')).toBe(false)
})

it('a drawing that could not be made is made once another one has fetched the library', async () => {
  library.online = false
  await page()
  await vi.waitFor(() => expect(frame().dataset.state).not.toBe('drawn'))
  await new Promise(resolve => setTimeout(resolve, 20))
  library.online = true
  for (const tell of arrived) tell()
  await vi.waitFor(() => expect(frame().dataset.state).toBe('drawn'))
  await editor!.destroy()
  editor = undefined
  expect(arrived.size).toBe(0)
})

it('says what is wrong in words, with a line when it is known', () => {
  expect(saying(new NotFinished(7), true)).toBe('Line 7 is not finished, so this is the drawing from before it.')
  expect(saying(new NotFinished(undefined), false)).toBe('This is not finished.')
  expect(saying(new NotFinished(undefined, true), false)).toBe('This is too much for one drawing.')
})
