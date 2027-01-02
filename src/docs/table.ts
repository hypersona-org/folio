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
