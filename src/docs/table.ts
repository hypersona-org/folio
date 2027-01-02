import type { RenderType } from '@milkdown/kit/component/table-block'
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
