import { afterEach, describe, expect, it } from 'vitest'
import { Editor, defaultValueCtx, editorViewCtx, rootCtx } from '@milkdown/kit/core'
import { commonmark } from '@milkdown/kit/preset/commonmark'
import { gfm } from '@milkdown/kit/preset/gfm'
import { getMarkdown } from '@milkdown/kit/utils'
import { plainTables } from './table'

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
    .use(commonmark).use(gfm).create()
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
})
