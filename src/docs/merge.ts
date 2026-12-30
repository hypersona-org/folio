/**
 * Merges two versions of a page that both grew from the same text: the one on this device and the one another app
 * stored (THU-1434). It works per block: a paragraph, a heading, one item of a list, a table, a callout or a code
 * block. A block only one side changed takes that change. Where both changed the same block, the one on this device
 * stays and the other is answered as a clash, so the page can offer it. Nothing the other side wrote goes without
 * being in the text or in a clash.
 *
 * The texts must be written the same way, as the editor writes them. Otherwise a list with another bullet counts as
 * changed.
 */

/** One block of a page, with the empty lines that stood before it. */
interface Block {
  text: string
  gap: number
}

/** A block both sides changed: this device's stays in the page, after which the other can be put. */
export interface Clash {
  /** The block in the page the other version belongs after. Empty for the start of the page. */
  after: string
  /** What the other app wrote there. */
  theirs: string
}

export interface Merged {
  text: string
  clashes: Clash[]
}

const ITEM = /^\s*(?:[-*+]|\d+[.)])(?:\s|$)/
const FENCE = /^\s*(`{3,}|~{3,})/

/** The blocks of a page, in order. */
export function blocksOf(markdown: string): Block[] {
  const blocks: Block[] = []
  let lines: string[] = []
  let gap = 0
  let empty = 0
  let fence: string | undefined
  const close = () => {
    if (lines.length > 0) blocks.push({ text: lines.join('\n'), gap })
    lines = []
  }
  const begin = (line: string) => {
    close()
    lines = [line]
    gap = empty
  }
  for (const line of markdown.split('\n')) {
    if (fence !== undefined) {
      lines.push(line)
      if (line.trim().startsWith(fence) && line.trim().replaceAll(fence[0]!, '') === '') fence = undefined
      continue
    }
    if (line.trim() === '') {
      empty++
      continue
    }
    const item = ITEM.test(line)
    // Text set in under an item of a list, after an empty line, is still that item's.
    const within = !item && lines.length > 0 && ITEM.test(lines[0]!) && /^\s{2}/.test(line)
    if (item || (empty > 0 && !within) || lines.length === 0) begin(line)
    else lines.push(...Array<string>(empty).fill(''), line)
    empty = 0
    fence = FENCE.exec(line)?.[1]
  }
  close()
  return blocks
}

/** The page's Markdown with these blocks: items of one list stay together, anything else has an empty line between. */
function written(blocks: Block[]): string {
  const text = blocks.map((block, at) => {
    if (at === 0) return block.text
    const together = ITEM.test(block.text) && ITEM.test(blocks[at - 1]!.text)
    return '\n'.repeat((together ? block.gap : Math.max(1, block.gap)) + 1) + block.text
  }).join('')
  return text === '' ? '' : `${text}\n`
}

/** For each block of `from`, the place of the same block in `to`, in order, or -1: their longest common run. */
function same(from: Block[], to: Block[]): number[] {
  const found = Array<number>(from.length).fill(-1)
  let start = 0
  while (start < from.length && start < to.length && from[start]!.text === to[start]!.text) found[start] = start++
  let end = 0
  while (end < from.length - start && end < to.length - start && from.at(-1 - end)!.text === to.at(-1 - end)!.text) {
    found[from.length - 1 - end] = to.length - 1 - end
    end++
  }
  align(from.length - start - end, to.length - start - end, (i, j) => from[start + i]!.text === to[start + j]!.text ? 1 : 0)
    .forEach(([i, j]) => { found[start + i] = start + j })
  return found
}

/** The pairs of two rows, in order, that together have the highest score. A pair that scores 0 is none. */
function align(rows: number, columns: number, score: (i: number, j: number) => number): [number, number][] {
  if (rows === 0 || columns === 0) return []
  const best = Array.from({ length: rows + 1 }, () => new Float64Array(columns + 1))
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = columns - 1; j >= 0; j--) {
      const pair = score(i, j)
      best[i]![j] = Math.max(best[i + 1]![j]!, best[i]![j + 1]!, pair > 0 ? pair + best[i + 1]![j + 1]! : 0)
    }
  }
  const pairs: [number, number][] = []
  let i = 0
  let j = 0
  while (i < rows && j < columns) {
    if (best[i]![j] === best[i + 1]![j]) i++
    else if (best[i]![j] === best[i]![j + 1]) j++
    else pairs.push([i++, j++])
  }
  return pairs
}

/** How much two blocks have in common, from 0 to 1, by their words: the same block, changed, has many. */
function likeness(one: string, other: string): number {
  const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  const mine = words(one)
  const left = new Map<string, number>()
  for (const word of mine) left.set(word, (left.get(word) ?? 0) + 1)
  const theirs = words(other)
  let shared = 0
  for (const word of theirs) {
    const count = left.get(word) ?? 0
    if (count > 0) {
      shared++
      left.set(word, count - 1)
    }
  }
  return mine.length + theirs.length === 0 ? 0 : 2 * shared / (mine.length + theirs.length)
}

/** Blocks that share at least this much are one block that was changed. */
const ALIKE = 0.3

/** What one side did to the text both started from. */
interface Side {
  /** For each block of that text: what it is now, or undefined when it was taken out. */
  now: (Block | undefined)[]
  /** The new blocks after each block of that text; the first list is for the start of the page. */
  added: Block[][]
}

function sideOf(base: Block[], blocks: Block[]): Side {
  const found = same(base, blocks)
  const now: (Block | undefined)[] = found.map(at => at < 0 ? undefined : blocks[at]!)
  const added: Block[][] = Array.from({ length: base.length + 1 }, () => [])
  let from = 0
  let to = 0
  for (let next = 0; next <= base.length; next++) {
    if (next < base.length && found[next]! < 0) continue
    const end = next === base.length ? blocks.length : found[next]!
    // Between two blocks that stayed: which of the old blocks became which of the new ones.
    const olds = base.slice(from, next)
    const news = blocks.slice(to, end)
    const score = (i: number, j: number) => {
      const alike = likeness(olds[i]!.text, news[j]!.text)
      return alike >= ALIKE ? alike : 0
    }
    // One block that became one other is that block, however different it is now.
    const pairs = olds.length === 1 && news.length === 1 ? [[0, 0]] as [number, number][] : align(olds.length, news.length, score)
    let slot = from
    let at = 0
    for (const [i, j] of pairs) {
      added[slot]!.push(...news.slice(at, j))
      now[from + i] = news[j]!
      slot = from + i + 1
      at = j + 1
    }
    added[slot]!.push(...news.slice(at))
    from = next + 1
    to = end + 1
  }
  return { now, added }
}

/**
 * The page with the changes of both sides. Without `base`, the text both started from is not known: what the two have
 * in common stands in for it.
 */
export function merge(base: string | undefined, mine: string, theirs: string): Merged {
  const ours = blocksOf(mine)
  const others = blocksOf(theirs)
  const shared = same(ours, others)
  const from = base === undefined ? ours.filter((_, at) => shared[at]! >= 0) : blocksOf(base)
  const here = sideOf(from, ours)
  const there = sideOf(from, others)
  const out: Block[] = []
  const clashes: Clash[] = []
  const clash = (block: Block) => clashes.push({ after: out.at(-1)?.text ?? '', theirs: block.text })

  const both = (slot: number) => {
    const own = here.added[slot]!
    const other = there.added[slot]!
    // Both added a block that says nearly the same: that is one block, and this device's stays.
    const pairs = new Map(align(own.length, other.length, (i, j) => {
      const alike = likeness(own[i]!.text, other[j]!.text)
      return own[i]!.text === other[j]!.text ? 2 : alike >= 0.5 ? alike : 0
    }))
    let at = 0
    own.forEach((block, i) => {
      const pair = pairs.get(i)
      if (pair !== undefined) {
        out.push(...other.slice(at, pair))
        at = pair + 1
      }
      out.push(block)
      if (pair !== undefined && other[pair]!.text !== block.text) clash(other[pair]!)
    })
    out.push(...other.slice(at))
  }

  both(0)
  from.forEach((was, at) => {
    const own = here.now[at]
    const other = there.now[at]
    const changed = own?.text !== was.text
    const changedThere = other?.text !== was.text
    const stays = changed ? own : other
    if (stays !== undefined) out.push(stays)
    if (changed && changedThere && other !== undefined && other.text !== own?.text) clash(other)
    both(at + 1)
  })
  return { text: written(out), clashes }
}

/** The page with the other app's version of each clash put after the block that stayed, or at the end without it. */
export function withOthers(markdown: string, clashes: Clash[]): string {
  const blocks = blocksOf(markdown)
  for (const { after, theirs } of clashes) {
    const found = after === '' ? -1 : blocks.findIndex(block => block.text === after)
    const place = after === '' ? 0 : found < 0 ? blocks.length : found + 1
    blocks.splice(place, 0, { text: theirs, gap: 0 })
  }
  return written(blocks)
}
