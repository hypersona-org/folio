import { afterEach, describe, expect, it } from 'vitest'
import { Editor, defaultValueCtx, editorViewCtx, rootCtx } from '@milkdown/kit/core'
import { commonmark } from '@milkdown/kit/preset/commonmark'
import { gfm } from '@milkdown/kit/preset/gfm'
import { getMarkdown } from '@milkdown/kit/utils'
import { TextSelection } from '@milkdown/kit/prose/state'
import { plainTables, tableCells, tableKeys } from './table'

let editor: Editor | undefined
afterEach(async () => {
  await editor?.destroy()
  editor = undefined
  document.body.replaceChildren()
})

/** What the page holds after one letter is typed in its first line. */
async function typed(markdown: string) {
  const root = document.createElement('div')
  document.body.append(root)
  editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root)
      ctx.set(defaultValueCtx, markdown)
      plainTables(ctx)
    })
    .use(commonmark).use(gfm).use(tableKeys).use(tableCells).create()
  const view = editor.ctx.get(editorViewCtx)
  view.dispatch(view.state.tr.insertText('X', 1))
  return editor.action(getMarkdown())
}

describe('A table in a page', () => {
  it('keeps its rows as they are when a letter is typed elsewhere', async () => {
    const table = '| Bed | What grows there |\n| - | :-: |\n| 1 | Garlic |\n| 2 | Beans, and \\| peas |\n| | Nothing yet |\n'
    expect(await typed(`Beds\n\n${table}`)).toBe(`XBeds\n\n${table}`)
  })

  it('that an older Folio padded loses the spaces once, and keeps its sides', async () => {
    const padded = '| Bed | What grows there |\n| :-- | ---------------: |\n| 1   |           Garlic |\n'
    const short = '| Bed | What grows there |\n| :- | -: |\n| 1 | Garlic |\n'
    expect(await typed(`Beds\n\n${padded}`)).toBe(`XBeds\n\n${short}`)
    await editor!.destroy()
    expect(await typed(`Beds\n\n${short}`)).toBe(`XBeds\n\n${short}`)
  })

  /** Puts the caret at the end of these words, presses Tab and types. */
  function tabAfter(words: string, then: string) {
    const view = editor!.ctx.get(editorViewCtx)
    let end = 0
    view.state.doc.descendants((node, pos) => { if (node.isText && node.text === words) end = pos + node.nodeSize })
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end)))
    const key = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    view.dom.dispatchEvent(key)
    view.dispatch(view.state.tr.insertText(then))
    return key.defaultPrevented
  }

  it('gets a new row when Tab is pressed in its last cell', async () => {
    const table = '| Bed | What grows there |\n| - | -: |\n| 1 | Garlic |\n'
    await typed(`Beds\n\n${table}\nLast line\n`)
    expect(tabAfter('Garlic', '2')).toBe(true)
    expect(editor!.action(getMarkdown())).toBe(`XBeds\n\n${table}| 2 | |\n\nLast line\n`)
  })

  it('gets one new row when Tab is pressed in a table with only a header', async () => {
    const table = '| Bed | What grows there |\n| - | -: |\n'
    await typed(`Beds\n\n${table}\nLast line\n`)
    expect(tabAfter('What grows there', '1')).toBe(true)
    expect(editor!.action(getMarkdown())).toBe(`XBeds\n\n${table}| 1 | |\n\nLast line\n`)
  })

  it('gets no row from Tab in another cell, or outside it', async () => {
    const table = '| Bed | What grows there |\n| - | - |\n| 1 | Garlic |\n'
    await typed(`Beds\n\n${table}\nLast line\n`)
    expect(tabAfter('1', 'Leeks')).toBe(true)
    expect(editor!.action(getMarkdown())).toContain('| 1 | Leeks |\n\nLast line\n')
    expect(tabAfter('Last line', '!')).toBe(false)
  })

  it('marks its cells of a few words, which stay on one line, also after typing', async () => {
    await typed('Beds\n\n| Bed | Sown |\n| - | - |\n| Garlic and onions in rows | 18 June |\n')
    const short = () => [...document.querySelectorAll('.short')].map(cell => cell.textContent)
    expect(short()).toEqual(['Bed', 'Sown', '18 June'])
    tabAfter('18 June', '2')
    expect(short()).toEqual(['Bed', 'Sown', '18 June', '2', ''])
    const view = editor!.ctx.get(editorViewCtx)
    view.dispatch(view.state.tr.insertText(', or later when it rains'))
    expect(short()).toEqual(['Bed', 'Sown', '18 June', ''])
  })
})
