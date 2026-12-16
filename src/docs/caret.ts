import type { Mark, MarkType, ResolvedPos } from '@milkdown/kit/prose/model'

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
