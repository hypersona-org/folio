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
export interface Block {
  text: string
  gap: number
}

/** A block both sides changed: this device's stays in the page, after which the other can be put. */
export interface Clash {
  /** The place in the merged page of the block the other version belongs after, or -1 for the start of the page. */
  after: number
  /** True when that block is only the one above: this device took the block itself out. */
  gone: boolean
  /** What the other app wrote there. */
  theirs: string
  /** What stood there before the other app changed it. Not known for a block that both added. */
  was?: string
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
export function same(from: Pick<Block, 'text'>[], to: Pick<Block, 'text'>[]): number[] {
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
export function align(rows: number, columns: number, score: (i: number, j: number) => number): [number, number][] {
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
  return alike(wordsOf(one), wordsOf(other))
}

/** The words of a block, each with how often it is there. */
export interface Words {
  counts: Map<string, number>
  total: number
}

export function wordsOf(text: string): Words {
  const counts = new Map<string, number>()
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1)
  return { counts, total: words.length }
}

export function alike(one: Words, other: Words): number {
  const [few, many] = one.counts.size < other.counts.size ? [one, other] : [other, one]
  let shared = 0
  for (const [word, count] of few.counts) shared += Math.min(count, many.counts.get(word) ?? 0)
  return one.total + other.total === 0 ? 0 : 2 * shared / (one.total + other.total)
}

/** Blocks that share at least this much are one block that was changed. */
export const ALIKE = 0.3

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
    // Counted once for each block: a page an assistant rewrote compares every block with every other.
    const oldWords = olds.map(block => wordsOf(block.text))
    const newWords = news.map(block => wordsOf(block.text))
    const score = (i: number, j: number) => {
      const share = alike(oldWords[i]!, newWords[j]!)
      return share >= ALIKE ? share : 0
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
  const { blocks, clashes } = mergeBlocks(base === undefined ? undefined : blocksOf(base), blocksOf(mine), blocksOf(theirs))
  return { text: written(blocks), clashes }
}

/** The same for the blocks themselves, also for a text that is cut in another way, such as a deck in its slides. */
export function mergeBlocks(base: Block[] | undefined, ours: Block[], others: Block[]): { blocks: Block[], clashes: Clash[] } {
  const shared = base === undefined ? same(ours, others) : []
  const from = base ?? ours.filter((_, at) => shared[at]! >= 0)
  const here = sideOf(from, ours)
  const there = sideOf(from, others)
  const out: Block[] = []
  const clashes: Clash[] = []
  const clash = (block: Block, gone = false, was?: string) => clashes.push({ after: out.length - 1, gone, theirs: block.text, ...(was !== undefined && { was }) })

  const both = (slot: number) => {
    const own = here.added[slot]!
    const other = there.added[slot]!
    // Both added a block that says nearly the same: that is one block, and this device's stays.
    const pairs = new Map(align(own.length, other.length, (i, j) => {
      const share = likeness(own[i]!.text, other[j]!.text)
      return own[i]!.text === other[j]!.text ? 2 : share >= 0.5 ? share : 0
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
    if (changed && changedThere && other !== undefined && other.text !== own?.text) clash(other, own === undefined, was.text)
    both(at + 1)
  })
  return { blocks: out, clashes }
}

/** What another app wrote in a page, with the page the places of the clashes are counted in. */
export interface Offer {
  page: string
  clashes: Clash[]
}

/** The same clashes, with their places in the page as it is now: the person wrote on, or another change came in. */
function follow({ page, clashes }: Offer, blocks: Block[]): Clash[] {
  const side = sideOf(blocksOf(page), blocks)
  return clashes.map((clash) => {
    let at = clash.after
    // Its block was taken out since: it belongs after the nearest one above that is still there.
    while (at >= 0 && side.now[at] === undefined) at--
    return { ...clash, after: at < 0 ? -1 : blocks.indexOf(side.now[at]!), gone: clash.gone || at !== clash.after }
  })
}

/**
 * One offer of an earlier one and what came in now. Of one block the newest version of the other app's text is enough:
 * an earlier version goes when the later one was made from it, or stands at the same place and holds all its words.
 * Every other one stays, also at the same place.
 */
export function joined(earlier: Offer | undefined, later: Offer): Offer {
  if (earlier === undefined) return later
  const passed = (old: Clash) => later.clashes.some(clash => clash.was === old.theirs || (clash.after === old.after && clash.gone === old.gone && holds(clash.theirs, old.theirs)))
  return { page: later.page, clashes: [...follow(earlier, blocksOf(later.page)).filter(old => !passed(old)), ...later.clashes] }
}

/** Whether every word of the shorter text is in the longer one, in the same order: leaving the shorter one out loses nothing. */
function holds(longer: string, shorter: string): boolean {
  const pieces = (text: string) => text.split(/\s+/).map(piece => piece.replace(/[.,;:!?]$/, ''))
  const rest = pieces(shorter)
  let at = 0
  for (const piece of pieces(longer)) if (piece === rest[at]) at++
  return at === rest.length
}

/** The page as it is now with the other app's version of each clash put below the block that stayed. */
export function withOthers(markdown: string, offer: Offer): string {
  const blocks = blocksOf(markdown)
  const clashes = follow(offer, blocks)
  const put = (after: number) => clashes.filter(clash => clash.after === after).map(({ theirs }) => ({ text: theirs, gap: 0 }))
  return written([...put(-1), ...blocks.flatMap((block, at) => [block, ...put(at)])])
}

/** The words of a block as a person reads them: a to-do line that became a link says the same. */
const said = (text: string) => text.replaceAll(/\[([^[\]]*)\]\([^()]*\)/g, '$1')

/**
 * What was typed (from `base` to `typed`) that the page as it is now does not say, each with the block it belongs
 * after. A block that says all of its words has it, wherever that stands. Only blocks that are not from `base` count,
 * or a short new line would seem to be there.
 */
export function unseen(base: string, now: string, typed: string): Clash[] {
  const from = blocksOf(base)
  const here = blocksOf(now)
  const stays = sideOf(from, here).now
  const wrote = sideOf(from, blocksOf(typed))
  const old = new Set(from.map(block => block.text))
  const changed = here.filter(block => !old.has(block.text)).map(block => said(block.text))
  const clashes: Clash[] = []
  let after = -1
  const look = (block: Block, gone: boolean) => {
    if (!changed.some(text => holds(text, said(block.text)))) clashes.push({ after, gone, theirs: block.text })
  }
  wrote.added[0]!.forEach(block => look(block, true))
  from.forEach((was, at) => {
    const place = stays[at]
    if (place !== undefined) after = here.indexOf(place)
    const block = wrote.now[at]
    if (block !== undefined && block.text !== was.text) look(block, place === undefined)
    wrote.added[at + 1]!.forEach(added => look(added, true))
  })
  return clashes
}

/** Whether a page has what was typed up to `typed`. One that still is a text from before does not, whatever that was. */
export function hasWords(now: string, from: string[], typed: string): boolean {
  return now === typed || (!from.includes(now) && unseen(from[0]!, now, typed).length === 0)
}
