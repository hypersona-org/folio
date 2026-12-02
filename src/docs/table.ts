import type { RenderType } from '@milkdown/kit/component/table-block'

/** A 24 px line drawing in the current text colour, as the formatting bar draws its icons (round v66). */
function icon(...paths: string[]): string {
  return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths.map(d => `<path d="${d}"/>`).join('')}</svg>`
}

const grip = icon('M9 6h.01', 'M15 6h.01', 'M9 12h.01', 'M15 12h.01', 'M9 18h.01', 'M15 18h.01')

/** The table's own controls (round v126): a grip on a column or a row, a + between them, and the column menu. */
export const TABLE_ICONS: Record<RenderType, string> = {
  add_row: icon('M12 5v14', 'M5 12h14'),
  add_col: icon('M12 5v14', 'M5 12h14'),
  delete_row: icon('M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'),
  delete_col: icon('M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'),
  align_col_left: icon('M21 6H3', 'M15 12H3', 'M17 18H3'),
  align_col_center: icon('M21 6H3', 'M17 12H7', 'M19 18H5'),
  align_col_right: icon('M21 6H3', 'M21 12H9', 'M21 18H7'),
  col_drag_handle: grip,
  row_drag_handle: grip,
}
