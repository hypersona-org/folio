import { afterEach, describe, expect, it } from 'vitest'
import { Editor, defaultValueCtx, editorViewCtx, remarkStringifyOptionsCtx, rootCtx } from '@milkdown/kit/core'
import { commonmark } from '@milkdown/kit/preset/commonmark'
import { gfm } from '@milkdown/kit/preset/gfm'
import { getMarkdown } from '@milkdown/kit/utils'
import { calloutOf, calloutSchema, kindOf, remarkCallouts } from './callout'

let editor: Editor | undefined
afterEach(async () => {
  await editor?.destroy()
  editor = undefined
})

/** Opens Markdown as Folio Docs does (CommonMark, GFM, callouts) and answers what the editor writes back, and its page. */
async function roundTrip(markdown: string): Promise<{ markdown: string, html: string }> {
  const root = document.createElement('div')
  document.body.append(root)
  editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root)
      ctx.set(defaultValueCtx, markdown)
      ctx.update(remarkStringifyOptionsCtx, options => ({ ...options, rule: '-' as const }))
    })
    .use(commonmark).use(gfm).use(remarkCallouts).use(calloutSchema)
    .create()
  return { markdown: editor.action(getMarkdown()), html: root.innerHTML }
}

describe('callouts are GitHub alerts', () => {
  it('reads a quote that starts with [!TIP] as a callout and writes the marker back unescaped', async () => {
    const { markdown, html } = await roundTrip('> [!TIP]\n> Water in the morning.\n')
    expect(html).toContain('<aside data-callout="tip" class="callout callout-tip"><p>Water in the morning.</p></aside>')
    expect(markdown).toContain('> [!TIP]')
    expect(markdown).not.toContain('\\[')
    expect(markdown).toContain('> Water in the morning.')
  })

  it('reads a pasted callout of an unknown kind as a note, so nothing pasted is written as raw Markdown', async () => {
    await roundTrip('Start.\n')
    const view = editor!.ctx.get(editorViewCtx)
    view.pasteHTML('<aside data-callout="X]\n\n<img src=x onerror=alert(1)>"><p>Pasted.</p></aside>')
    const markdown = editor!.action(getMarkdown())
    expect(markdown).toContain('> [!NOTE]')
    expect(markdown).toContain('> Pasted.')
    expect(markdown).not.toContain('<img')
    expect(markdown).not.toContain('onerror')
    expect(kindOf('Warning')).toBe('warning')
    expect(kindOf('x]')).toBe('note')
  })

  it('leaves a plain quote a quote, and a marker in lower case is read too', async () => {
    const { html } = await roundTrip('> Just a quote\n\n> [!warning] Mind the frost\n')
    expect(html).toContain('<blockquote><p>Just a quote</p></blockquote>')
    expect(html).toContain('data-callout="warning"')
    expect(html).toContain('Mind the frost')
  })

  it('keeps tables as GFM tables and writes a divider as ---', async () => {
    const { markdown } = await roundTrip('| Bed | Crop |\n| --- | --- |\n| 1 | Garlic |\n\n***\n\nend\n')
    expect(markdown).toMatch(/\| Bed +\| Crop +\|/)
    expect(markdown).toMatch(/\| 1 +\| Garlic \|/)
    expect(markdown).toContain('\n---\n')
  })

  it('does not take a quote with another first line for a callout', () => {
    expect(calloutOf({ type: 'blockquote', children: [{ type: 'paragraph', children: [{ type: 'text', value: '[!NOPE] x' }] }] })).toBeUndefined()
  })
})
