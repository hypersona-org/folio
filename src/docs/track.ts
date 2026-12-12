import type { Node } from '@milkdown/kit/prose/model'
import type { Suggestion } from './suggestions'
import { isBlock, locate } from './suggestions'
import { replaceLinks } from '../text'

/** The text of a page as the person reads it, with the document position of every character. */
export interface TextIndex {
  text: string
  positions: number[]
  /** For every character, the position right after the top-level block it is in. */
  blockEnds: number[]
}

/**
 * The page's readable text, block after block with an empty line between, so a suggestion's text can be found in it.
 * An inline node that is not text, such as an image, counts as one character that no text matches.
 */
export function indexText(doc: Node): TextIndex {
  const index: TextIndex = { text: '', positions: [], blockEnds: [] }
  const addBlock = (block: Node, start: number, end: number) => {
    if (index.text !== '') {
      index.text += '\n\n'
      index.positions.push(-1, -1)
      index.blockEnds.push(end, end)
    }
    block.forEach((child, childOffset) => {
      const at = start + childOffset
      if (child.isText) {
        for (let i = 0; i < child.text!.length; i++) {
          index.text += child.text![i]
          index.positions.push(at + i)
          index.blockEnds.push(end)
        }
      }
      else {
        index.text += '\uFFFC'
        index.positions.push(at)
        index.blockEnds.push(end)
      }
    })
  }
  doc.forEach((top, offset) => {
    const end = offset + top.nodeSize
    if (top.isTextblock) {
      addBlock(top, offset + 1, end)
      return
    }
    top.descendants((node, pos) => {
      if (!node.isTextblock) return true
      addBlock(node, offset + 1 + pos + 1, end)
      return false
    })
  })
  return index
}

/** Markdown as the person reads it: no emphasis marks, no heading marks, a link as its text. */
export function readable(markdown: string): string {
  const linked = replaceLinks(replaceLinks(markdown, true, () => '￼'), false, label => label)
  return linked
    .replace(/^#{1,6}\s+/gm, '')
    // A list mark, and the box of a task, at the start of a line. Blank lines before it stay.
    .replace(/^[ \t]*[-*+][ \t]+(\[[ xX]\][ \t]+)?/gm, '')
    .replace(/(\*\*|__|\*|_|`)/g, '')
}

/** Where a suggestion sits in the page, in document positions. */
export interface Tracked {
  suggestion: Suggestion
  /** The text it replaces or removes; empty for an insertion. */
  from: number
  to: number
  /** For a new section: the position after the block it follows. */
  blockAt?: number
}

/** Finds each suggestion in the page. One whose text is no longer in the page is left out. */
export function track(doc: Node, suggestions: Suggestion[]): Tracked[] {
  const index = indexText(doc)
  return suggestions.flatMap((suggestion): Tracked[] => {
    const plain = {
      ...suggestion,
      ...(suggestion.before === undefined ? {} : { before: readable(suggestion.before) }),
      ...(suggestion.anchor === undefined ? {} : { anchor: readable(suggestion.anchor) }),
    }
    const place = locate(index.text, plain)
    if (place === undefined) return []
    if (isBlock(suggestion)) {
      const at = Math.max(0, place.to - 1)
      const blockAt = index.text.length === 0 ? doc.content.size : index.blockEnds[at] ?? doc.content.size
      return [{ suggestion, from: blockAt, to: blockAt, blockAt }]
    }
    if (place.from === index.text.length) {
      const last = index.positions.length === 0 ? 1 : index.positions[index.positions.length - 1]! + 1
      return [{ suggestion, from: last, to: last }]
    }
    if (place.from === place.to) {
      const before = index.positions[place.from - 1]
      const at = before === undefined || before < 0 ? index.positions[place.from]! : before + 1
      return [{ suggestion, from: at, to: at }]
    }
    const from = index.positions[place.from]!
    const to = index.positions[place.to - 1]! + 1
    if (from < 0 || to < 0) return []
    return [{ suggestion, from, to }]
  })
}
