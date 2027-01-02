import { Fragment } from '@milkdown/kit/prose/model'
import type { Node, NodeType } from '@milkdown/kit/prose/model'
import { TextSelection } from '@milkdown/kit/prose/state'
import type { EditorState, Transaction } from '@milkdown/kit/prose/state'
import type { BlockKind } from './format'
import { bare, keepOpen, openToggles } from './toggle'

/**
 * What the menu of a block does: copy it, move it past the one beside it, make it another kind and delete it. A block is
 * a paragraph, a heading, one item of a list, a table, a quote, a callout, a toggle or a divider, named by where it
 * starts in the page.
 */
export type TurnKind = BlockKind | 'callout' | 'toggle'
export type BlockAction = 'copy' | 'up' | 'down' | 'delete' | { turn: TurnKind }

/** The block the caret is in, as the handle finds the one under the pointer: the first line of a quote is the quote. */
export function blockAt(state: EditorState): number | undefined {
  const { $from } = state.selection
  if ($from.depth === 0) return $from.nodeAfter === null ? undefined : $from.pos
  for (let depth = 1; depth <= $from.depth; depth++) if ($from.node(depth).type.name === 'table') return $from.before(depth)
  const depth = $from.depth
  return depth > 1 && $from.index(depth - 1) === 0 ? $from.before(depth - 1) : $from.before(depth)
}

/**
 * Where the block that started at `pos` starts after a change, such as one from another device, or undefined when it is
 * gone or says something else by then: what was asked of it is not done to the block that took its place. A new tick or
 * the like leaves it the same block.
 */
export function follow(before: Node, pos: number, tr: Transaction): number | undefined {
  const node = before.nodeAt(pos)
  if (node === null) return undefined
  const same = (now: Node | null) => now !== null && now.type === node.type && now.content.eq(node.content)
  // A block put in just before it can take its start along: then its end still says where it is.
  const near = [tr.mapping.map(pos), tr.mapping.map(pos + node.nodeSize, -1) - node.nodeSize]
    .find(at => at >= 0 && at <= tr.doc.content.size && same(tr.doc.nodeAt(at)))
  if (near !== undefined) return near
  // A change from elsewhere can take it out and write it again further on: it is that one, when there is only one.
  const found: number[] = []
  tr.doc.descendants((now, at) => { if (same(now)) found.push(at) })
  return found.length === 1 ? found[0] : undefined
}

const LISTS = ['bullet_list', 'ordered_list']
const isList = (node: Node | null | undefined) => node != null && LISTS.includes(node.type.name)

/** What a block is now, or undefined for one that cannot become another kind: a table or a divider. */
export function kindAt(doc: Node, pos: number): TurnKind | undefined {
  const node = doc.nodeAt(pos)
  switch (node?.type.name) {
    case 'paragraph': return 'text'
    case 'heading': return `h${Math.min(3, Number(node.attrs.level))}` as BlockKind
    case 'code_block': return 'codeblock'
    case 'blockquote': return 'quote'
    case 'callout': return 'callout'
    case 'toggle': return 'toggle'
    case 'list_item': return node.attrs.checked != null ? 'todo' : doc.resolve(pos).parent.type.name === 'ordered_list' ? 'ordered' : 'bullet'
    default: return undefined
  }
}

/** A list with one item moves and goes as a whole. */
function whole(doc: Node, pos: number): number {
  const $pos = doc.resolve(pos)
  return isList($pos.parent) && $pos.parent.childCount === 1 ? $pos.before() : pos
}

/** The block above or below changes places with this one, so the caret stays where it is in the text. */
export function move(state: EditorState, at: number, way: 'up' | 'down'): Transaction | undefined {
  const pos = whole(state.doc, at)
  const $pos = state.doc.resolve(pos)
  const { parent } = $pos
  const node = $pos.nodeAfter
  const index = $pos.index()
  const other = way === 'up' ? $pos.nodeBefore : parent.maybeChild(index + 1)
  if (node === null || other == null) return undefined
  const first = Math.min(index, way === 'up' ? index - 1 : index + 1)
  // The name of a toggle stays first, and an item of a list starts with its line.
  if (!parent.canReplace(first, first + 2, Fragment.from(way === 'up' ? [node, other] : [other, node]))) return undefined
  const from = way === 'up' ? pos - other.nodeSize : pos + node.nodeSize
  const to = way === 'up' ? from + node.nodeSize : pos
  const tr = state.tr.delete(from, from + other.nodeSize).insert(to, other)
  // The toggles that change places stay as they were, open or closed.
  const all = openToggles(state).map((open) => {
    if (open >= from && open < from + other.nodeSize) return open - from + to
    if (open < pos || open >= pos + node.nodeSize) return open
    return way === 'up' ? open - other.nodeSize : open + other.nodeSize
  })
  return tr.setMeta(keepOpen, { all }).scrollIntoView()
}

/** The same block once more, under it. */
export function duplicate(state: EditorState, pos: number): Transaction | undefined {
  const node = state.doc.nodeAt(pos)
  if (node === null) return undefined
  const end = pos + node.nodeSize
  const tr = state.tr.insert(end, node)
  const caret = TextSelection.findFrom(tr.doc.resolve(end), 1, true)
  return (caret === null || caret.from >= end + node.nodeSize ? tr : tr.setSelection(caret)).scrollIntoView()
}

/** The page without the block. What held only this block goes with it. */
export function remove(state: EditorState, at: number): Transaction | undefined {
  let pos = at
  let $pos = state.doc.resolve(pos)
  while ($pos.depth > 0 && $pos.parent.childCount === 1) {
    pos = $pos.before()
    $pos = state.doc.resolve(pos)
  }
  const node = $pos.nodeAfter
  if (node === null) return undefined
  const { parent } = $pos
  const index = $pos.index()
  const tr = parent.canReplace(index, index + 1)
    ? state.tr.delete(pos, pos + node.nodeSize)
    : state.tr.replaceWith(pos, pos + node.nodeSize, state.schema.nodes.paragraph!.create())
  return tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(pos, tr.doc.content.size)), -1)).scrollIntoView()
}

/** The blocks that are in a block, with its own words as a paragraph. */
function inside(node: Node): Node[] {
  const paragraph = node.type.schema.nodes.paragraph!
  switch (node.type.name) {
    case 'heading': return [paragraph.create(null, node.content)]
    case 'code_block': return node.textContent.split('\n').map(line => paragraph.create(null, line === '' ? null : node.type.schema.text(line)))
    case 'toggle': return [paragraph.create(null, node.firstChild!.content), ...(bare(node) ? [] : node.children.slice(1))]
    case 'paragraph': return [node]
    default: return [...node.children]
  }
}

const isLink = (node: Node) => node.marks.some(mark => mark.type.name === 'link')

/** True when a block holds something that code cannot show: a picture, or the address of a link. */
export function holdsMore(node: Node): boolean {
  let more = false
  node.descendants((child) => {
    if (isLink(child) || (child.isLeaf && !child.isText && child.type.name !== 'hardbreak')) more = true
    return !more
  })
  return more
}

/** True when a line is only words: a link or a picture does not fit in the name of a toggle. */
function onlyWords(line: Node): boolean {
  return line.type.name === 'paragraph' && line.children.every(child => child.isText && !isLink(child))
}

function made(blocks: Node[], kind: TurnKind, schema: EditorState['schema']): Node[] {
  const type = (name: string): NodeType => schema.nodes[name]!
  const [first, ...rest] = blocks as [Node, ...Node[]]
  const line = first.type.name === 'paragraph' ? blocks : [type('paragraph').create(), ...blocks]
  switch (kind) {
    case 'text': return blocks
    case 'h1': case 'h2': case 'h3':
      return first.type.name === 'paragraph' ? [type('heading').create({ level: Number(kind[1]) }, first.content), ...rest] : blocks
    case 'bullet': return [type('bullet_list').create({ spread: false }, type('list_item').create({ spread: false }, line))]
    case 'todo': return [type('bullet_list').create({ spread: false }, type('list_item').create({ spread: false, checked: false }, line))]
    case 'ordered': return [type('ordered_list').create({ spread: false }, type('list_item').create({ spread: false, listType: 'ordered', label: '1.' }, line))]
    case 'quote': return [type('blockquote').create(null, blocks)]
    case 'callout': return [type('callout').create({ kind: 'note' }, blocks)]
    case 'codeblock': {
      const text = blocks.map(block => block.textBetween(0, block.content.size, '\n', '\n')).join('\n')
      return [type('code_block').create(null, text === '' ? null : schema.text(text))]
    }
    case 'toggle': {
      const named = onlyWords(first)
      const body = named ? rest : blocks
      return [type('toggle').create(null, [
        type('toggle_title').create(null, named && first.textContent !== '' ? schema.text(first.textContent) : null),
        ...(body.length === 0 ? [type('paragraph').create()] : body),
      ])]
    }
  }
}

/** The block as another kind, with everything that is in it. Undefined when it cannot be one. */
export function turnInto(state: EditorState, pos: number, kind: TurnKind): Transaction | undefined {
  const { doc, schema } = state
  const node = doc.nodeAt(pos)
  const now = kindAt(doc, pos)
  if (node === null || now === undefined || now === kind) return undefined
  if (kind === 'codeblock' && holdsMore(node)) return undefined
  // A line of a list with bullets is ticked or not: its place in the list stays.
  if ((now === 'todo' || now === 'bullet') && (kind === 'todo' || kind === 'bullet') && doc.resolve(pos).parent.type.name === 'bullet_list') {
    return state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, checked: kind === 'todo' ? false : null })
  }
  let blocks = made(inside(node), kind, schema)
  const $pos = doc.resolve(pos)
  let from = pos
  let to = pos + node.nodeSize
  let lead = 0
  if (node.type.name === 'list_item') {
    // One item leaves its list: what stood above and under it stay lists.
    const list = $pos.parent
    const index = $pos.index()
    const above = list.children.slice(0, index)
    const under = list.children.slice(index + 1)
    from = $pos.before()
    to = from + list.nodeSize
    const order = Number(list.attrs.order ?? 1)
    blocks = [
      ...(above.length > 0 ? [list.copy(Fragment.from(above))] : []),
      ...blocks,
      ...(under.length > 0 ? [list.type.create(list.type.name === 'ordered_list' ? { ...list.attrs, order: order + above.length } : list.attrs, under)] : []),
    ]
    lead = above.length > 0 ? blocks[0]!.nodeSize : 0
  }
  // Beside a list of the same kind it is one more item of that list.
  const $from = doc.resolve(from)
  const before = $from.nodeBefore
  const after = doc.resolve(to).nodeAfter
  if (isList(blocks[0]) && before?.type === blocks[0]!.type) {
    from -= before.nodeSize
    lead += before.nodeSize - 2
    blocks[0] = before.copy(before.content.append(blocks[0]!.content))
  }
  const last = blocks.at(-1)!
  if (isList(last) && after?.type === last.type) {
    to += after.nodeSize
    blocks[blocks.length - 1] = last.copy(last.content.append(after.content))
  }
  const $start = doc.resolve(from)
  if (!$start.parent.canReplace($start.index(), doc.resolve(to).index(), Fragment.from(blocks))) return undefined
  const tr = state.tr.replaceWith(from, to, blocks)
  const start = from + lead
  if (kind === 'toggle') tr.setMeta(keepOpen, { pos: start, open: true })
  return tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(start + 1, tr.doc.content.size)))).scrollIntoView()
}

/** The words of a block, line by line, with where each line starts: a block of code has several, and so has a broken line. */
function linesIn(block: Node): { start: number, size: number }[] {
  let start = 0
  return block.textBetween(0, block.content.size, undefined, leaf => leaf.type.name === 'hardbreak' ? '\n' : ' ').split('\n').map(({ length: size }) => {
    const line = { start, size }
    start += size + 1
    return line
  })
}

/** The line of a place in the page, as the how-manieth line with words it is, and how far in it the place is. */
function lineOf(doc: Node, pos: number): { line: number, into: number } | undefined {
  let before = 0
  let found: { line: number, into: number } | undefined
  doc.descendants((node, at) => {
    if (!node.isTextblock) return found === undefined
    const lines = linesIn(node)
    if (pos > at && pos < at + node.nodeSize) {
      const line = lines.filter(each => each.start <= pos - at - 1).length - 1
      found = { line: before + line, into: pos - at - 1 - lines[line]!.start }
    }
    before += lines.length
    return false
  })
  return found
}

function placeOf(doc: Node, { line, into }: { line: number, into: number }): number | undefined {
  let before = 0
  let found: number | undefined
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return found === undefined
    const lines = linesIn(node)
    const here = lines[line - before]
    if (here !== undefined) found = pos + 1 + here.start + Math.min(into, here.size)
    before += lines.length
    return false
  })
  return found
}

/**
 * Every block the selection is in as another kind, in one change, with the caret or the selection where it was: for the
 * keys above the keyboard of a phone, which a person presses while typing.
 */
export function turnTyped(state: EditorState, kind: TurnKind): Transaction | undefined {
  const { doc, selection } = state
  const places = new Set<number>()
  doc.nodesBetween(selection.from, selection.to, (node, pos) => {
    if (!node.isTextblock) return true
    const at = blockAt(state.apply(state.tr.setSelection(TextSelection.create(doc, pos + 1))))
    if (at !== undefined) places.add(at)
    return false
  })
  const tr = state.tr
  let now = state
  // From the last to the first: what changes under a block leaves its place as it was.
  for (const pos of [...places].sort((a, b) => b - a)) {
    const one = turnInto(now, pos, kind)
    if (one === undefined) continue
    for (const step of one.steps) tr.step(step)
    now = now.apply(one)
  }
  if (!tr.docChanged) return undefined
  tr.setMeta(keepOpen, { all: openToggles(now) })
  const back = (pos: number) => {
    const line = lineOf(doc, pos)
    return line === undefined ? undefined : placeOf(tr.doc, line)
  }
  const anchor = back(selection.anchor)
  const head = back(selection.head)
  if (anchor !== undefined && head !== undefined) tr.setSelection(TextSelection.create(tr.doc, anchor, head))
  else tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(selection.from, tr.doc.content.size))))
  return tr.scrollIntoView()
}

/**
 * An empty line for a new block: under the line the caret is in, or under the whole list, table or toggle it is a part
 * of. Undefined when the caret already is on an empty line.
 */
export function lineUnder(state: EditorState): Transaction | undefined {
  const { $from } = state.selection
  const inTable = Array.from({ length: $from.depth }, (_, d) => $from.node(d)).some(node => node.type.name === 'table')
  if ($from.parent.type.name === 'paragraph' && $from.parent.content.size === 0 && !inTable) return undefined
  let depth = $from.depth
  for (let d = 1; d <= $from.depth; d++) {
    const node = $from.node(d)
    const named = node.type.name === 'toggle' && $from.node(d + 1)?.type.name === 'toggle_title'
    if (isList(node) || node.type.name === 'table' || named) {
      depth = d
      break
    }
  }
  const pos = depth === 0 ? state.selection.to : $from.after(depth)
  const tr = state.tr.insert(pos, state.schema.nodes.paragraph!.create())
  return tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1))).scrollIntoView()
}

export function act(state: EditorState, pos: number, action: BlockAction): Transaction | undefined {
  if (action === 'copy') return duplicate(state, pos)
  if (action === 'delete') return remove(state, pos)
  if (action === 'up' || action === 'down') return move(state, pos, action)
  return turnInto(state, pos, action.turn)
}
