import type { Mark, MarkType, ResolvedPos } from '@milkdown/kit/prose/model'
import type { EditorState } from '@milkdown/kit/prose/state'

/**
 * The link a caret stands in: inside it, or right after its last character.
 *
 * Milkdown 7.24 made links non-inclusive, so text typed after a link no longer joins it. ProseMirror then leaves the
 * link out of `marks()` at its end. The page still treats that caret as in the link: its card shows, and Save or
 * Remove act on the whole link (round v66).
 */
export function linkAt($pos: ResolvedPos, type: MarkType): Mark | undefined {
  return type.isInSet($pos.marks()) ?? type.isInSet($pos.nodeBefore?.marks ?? [])
}

/** True when the selection has the mark: all of it somewhere, or the caret is in it (a link also right after it). */
export function selectionHas(state: EditorState, type: MarkType): boolean {
  const { from, to, empty, $from } = state.selection
  if (!empty) return state.doc.rangeHasMark(from, to, type)
  if (state.storedMarks !== null) return type.isInSet(state.storedMarks) !== undefined
  const link = state.schema.marks.link
  return (type === link ? linkAt($from, type) : type.isInSet($from.marks())) !== undefined
}

/** The link the selection starts in, so the link field shows its address and Save or Remove find the whole link. */
export function selectionLink(state: EditorState): Mark | undefined {
  const type = state.schema.marks.link
  if (type === undefined) return undefined
  const { from, to, empty, $from } = state.selection
  return linkAt(empty ? $from : state.doc.resolve(Math.min(from + 1, to)), type)
}
