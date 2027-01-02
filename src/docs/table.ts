import { Plugin, TextSelection } from '@milkdown/kit/prose/state'
import type { Command } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'
import type { Node } from '@milkdown/kit/prose/model'
import { commandsCtx } from '@milkdown/kit/core'
import { addRowAfterCommand } from '@milkdown/kit/preset/gfm'
import { keymap } from '@milkdown/kit/prose/keymap'
import { findTable, fixTables, goToNextCell, isInTable } from '@milkdown/kit/prose/tables'
import { $prose } from '@milkdown/kit/utils'
import type { Ctx } from '@milkdown/kit/ctx'
import type { RenderType } from '@milkdown/kit/component/table-block'
import { remarkGFMPlugin } from '@milkdown/kit/preset/gfm'
import { iconMarkup } from '@/components/icons'
import type { IconName } from '@/components/icons'

const icon = (name: IconName) => iconMarkup(name, 14)

/** The table's own controls (round v126): a grip on a column or a row, a + between them, and the column menu. */
export const TABLE_ICONS: Record<RenderType, string> = {
  add_row: icon('plus'),
  add_col: icon('plus'),
  delete_row: icon('delete'),
  delete_col: icon('delete'),
  align_col_left: icon('left'),
  align_col_center: icon('center'),
  align_col_right: icon('right'),
  col_drag_handle: icon('grip'),
  row_drag_handle: icon('grip'),
}

/**
 * Keeps the cells of a table as short as they are written. The Markdown writer pads every cell of a column to the
 * widest one, so one letter typed anywhere on a page rewrote each of its tables, and every row of them counted as
 * changed: in a version, in a merge with another device, and for an agent that reads the page.
 */
export const plainTables = (ctx: Ctx) => ctx.update(remarkGFMPlugin.options.key, options => ({ ...options, tablePipeAlign: false }))

/**
 * Tab in the last cell of a table adds a row and goes to its first cell. Without it the browser takes the key: it
 * leaves the page, and what is typed next goes nowhere. With the last row or column chosen as a whole it does the same.
 */
export const tableKeys = $prose(ctx => {
  const tab: Command = (state, _dispatch, view) => {
    if (!isInTable(state) || goToNextCell(1)(state)) return false
    if (view === undefined) return false
    // A table with only a header holds a row without cells, which is the new one once it gets them.
    const only = findTable(state.selection.$from)!.node.lastChild!.childCount === 0 ? fixTables(state) : undefined
    if (only !== undefined) view.dispatch(only)
    else if (!ctx.get(commandsCtx).call(addRowAfterCommand.key)) return false
    const { doc, selection, tr } = view.state
    const table = findTable(selection.$from)!
    const added = table.start + table.node.content.size - table.node.lastChild!.nodeSize
    view.dispatch(tr.setSelection(TextSelection.near(doc.resolve(added + 1))).scrollIntoView())
    return true
  }
  return keymap({ Tab: tab })
})

/** A date, a price or a name: what a person expects on one line. */
const SHORT = 18

function shortCells(doc: Node) {
  const found: Decoration[] = []
  doc.descendants((node, pos) => {
    if (node.isTextblock) return false
    const role = node.type.spec.tableRole as string | undefined
    if (role !== 'cell' && role !== 'header_cell') return true
    if (node.textContent.length <= SHORT) found.push(Decoration.node(pos, pos + node.nodeSize, { class: 'short' }))
    return false
  })
  return DecorationSet.create(doc, found)
}

/**
 * Marks the cells of a table with a few words in them, which stay on one line. A browser that divides the width over
 * the columns otherwise breaks "18 June" in two to give a column of sentences more room.
 */
export const tableCells = $prose(() => {
  const plugin: Plugin<DecorationSet> = new Plugin<DecorationSet>({
    state: {
      init: (_, state) => shortCells(state.doc),
      apply: (tr, was) => tr.docChanged ? shortCells(tr.doc) : was,
    },
    props: { decorations: state => plugin.getState(state) },
  })
  return plugin
})
