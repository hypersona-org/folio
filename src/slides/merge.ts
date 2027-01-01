import { ALIKE, alike, align, merge, same, wordsOf } from '../docs/merge'
import { closed, last, opened } from './arrange'
import type { Slide } from './deck'
import { parseDeck } from './deck'

export interface MergedDeck {
  text: string
  /** True when both changed the same text, or one changed a slide the other took out. This device's stays. */
  clashed: boolean
}

/** A slide that stands elsewhere is the same slide when it shares at least this much. Nearer, less is enough. */
const MOVED = 0.5

/**
 * For each slide of `from`, its place in `to`, or -1 when it is no longer there. A slide that was moved is found again,
 * also when its words changed as well: a move that counts as a slide that went and one that came would bring a slide
 * back that the other side changed, or lose what was written in it.
 */
export function pairsOf(from: readonly string[], to: readonly string[]): number[] {
  const found = same(from.map(text => ({ text })), to.map(text => ({ text })))
  const taken = new Set(found)
  const pair = (i: number, j: number) => {
    found[i] = j
    taken.add(j)
  }
  const left = () => ({ olds: from.flatMap((_, i) => found[i]! < 0 ? [i] : []), news: to.flatMap((_, j) => taken.has(j) ? [] : [j]) })

  // Two slides stand in the same gap when the slide before them that stayed is the same one.
  const before = (row: readonly number[], at: number) => Math.max(-1, ...row.filter(each => each < at))
  const stayed = found.flatMap((j, i) => j < 0 ? [] : [{ i, j }])
  const gapBefore = (i: number) => before(stayed.map(each => each.i), i)
  const gapAfter = (j: number) => stayed.find(each => each.j === before(stayed.map(one => one.j), j))?.i ?? -1

  // Moved and otherwise as it was.
  for (const i of left().olds) {
    const j = to.findIndex((text, at) => !taken.has(at) && text === from[i])
    if (j >= 0) pair(i, j)
  }
  const { olds, news } = left()
  const oldWords = new Map(olds.map(i => [i, wordsOf(from[i]!)]))
  const newWords = new Map(news.map(j => [j, wordsOf(to[j]!)]))
  olds
    .flatMap(i => news.map(j => ({ i, j, near: gapBefore(i) === gapAfter(j), share: alike(oldWords.get(i)!, newWords.get(j)!) })))
    .filter(({ near, share }) => share >= (near ? ALIKE : MOVED))
    .sort((a, b) => b.share - a.share || Number(b.near) - Number(a.near) || Math.abs(a.i - a.j) - Math.abs(b.i - b.j))
    .forEach(({ i, j }) => { if (found[i]! < 0 && !taken.has(j)) pair(i, j) })
  // One slide that became one other is that slide, however different it is now.
  const rest = left()
  for (const i of rest.olds) {
    const gap = gapBefore(i)
    const there = rest.news.filter(j => gapAfter(j) === gap)
    if (there.length === 1 && rest.olds.filter(each => gapBefore(each) === gap).length === 1) pair(i, there[0]!)
  }
  return found
}

/** The slides that were moved: as few as can be, so that all others stand in the order they had. */
function movedOf(pairs: readonly number[]): Set<number> {
  const there = pairs.flatMap((to, was) => to < 0 ? [] : [{ was, to }])
  const runs: number[][] = []
  there.forEach(({ was, to }, at) => {
    const before = there.slice(0, at).map((each, k) => each.to < to ? runs[k]! : []).reduce((a, b) => b.length > a.length ? b : a, [])
    runs.push([...before, was])
  })
  const stay = new Set(runs.reduce((a, b) => b.length > a.length ? b : a, []))
  return new Set(there.map(each => each.was).filter(was => !stay.has(was)))
}

/** A slide of the merged deck: what it says, and which slide it is in each of the versions, if any. */
interface Placed {
  text: string
  was?: number
  /** Its place in the version of the other app. */
  other?: number
  /** It was the last slide where its text comes from, so it has no empty line for a separator at its end. */
  last: boolean
}

const wordsIn = (slide: Slide) => slide.text.trim()

/** The text in place of what the slide says, with the empty lines around it as they are. */
function within(slide: string, text: string): string {
  return slide.slice(0, slide.length - slide.trimStart().length) + text.trim() + slide.slice(slide.trimEnd().length)
}

/**
 * Merges two versions of a deck that both grew from `base`: the one on this device and the one another app stored. It
 * works per slide, and within a slide both changed per block, as a page is merged. Slides first, since every line that
 * parts two slides is the same: block by block, two new slides could become one. The slides stand in the order of this
 * device, with those that only the other app added or moved where that app put them.
 */
export function mergeDecks(base: string, mine: string, theirs: string): MergedDeck {
  if (mine === theirs || theirs === base) return { text: mine, clashed: false }
  if (mine === base) return { text: theirs, clashed: false }
  const [was, own, other] = [base, mine, theirs].map(each => parseDeck(each)) as [ReturnType<typeof parseDeck>, ReturnType<typeof parseDeck>, ReturnType<typeof parseDeck>]
  const front = own.frontMatter === was.frontMatter ? other.frontMatter : own.frontMatter
  let clashed = own.frontMatter !== was.frontMatter && other.frontMatter !== was.frontMatter && own.frontMatter !== other.frontMatter

  const [wasWords, ownWords, otherWords] = [was, own, other].map(each => each.slides.map(wordsIn)) as [string[], string[], string[]]
  const here = pairsOf(wasWords, ownWords)
  const there = pairsOf(wasWords, otherWords)
  const twins = twinsOf(here, there, ownWords, otherWords)

  const both = (text: string, from: string | undefined, its: string) => {
    const merged = merge(from, text.trim(), its)
    clashed ||= merged.clashes.length > 0
    return within(text, merged.text)
  }
  const placed: Placed[] = own.slides.flatMap((slide, at): Placed[] => {
    const from = here.indexOf(at)
    const ends = at === own.slides.length - 1
    if (from < 0) {
      const twin = twins.get(at)
      if (twin === undefined) return [{ text: slide.text, last: ends }]
      return [{ last: ends, text: ownWords[at] === otherWords[twin] ? slide.text : both(slide.text, undefined, otherWords[twin]!), other: twin }]
    }
    const to = there[from]!
    const changed = ownWords[at] !== wasWords[from]
    // The other app took it out. What was written in it here stays.
    if (to < 0) return changed ? [{ text: slide.text, was: from, last: ends }] : []
    const its = otherWords[to]!
    if (its === wasWords[from] || its === ownWords[at]) return [{ text: slide.text, was: from, other: to, last: ends }]
    if (changed) return [{ text: both(slide.text, wasWords[from], its), was: from, other: to, last: ends }]
    return [{ text: other.slides[to]!.text, was: from, other: to, last: to === other.slides.length - 1 }]
  })
  // Taken out here, and changed there.
  clashed ||= there.some((to, from) => to >= 0 && here[from]! < 0 && otherWords[to] !== wasWords[from])

  const movedHere = movedOf(here)
  const movedThere = movedOf(there)
  other.slides.forEach((slide, at) => {
    const from = there.indexOf(at)
    const known = placed.findIndex(each => each.other === at)
    if (known < 0 && from >= 0) return
    if (known >= 0 && (from < 0 || !movedThere.has(from) || movedHere.has(from))) return
    const [next] = known < 0 ? [{ text: slide.text, other: at, last: at === other.slides.length - 1 }] : placed.splice(known, 1)
    // After the slide it follows there, and after what this device added at that place. A slide that was moved here does
    // not take along one that the other app moved.
    let to = 0
    let follows = -1
    placed.forEach((each, i) => {
      if (each.other === undefined || each.other >= at || each.other < follows) return
      if (known >= 0 && each.was !== undefined && movedHere.has(each.was)) return
      to = i + 1
      follows = each.other
    })
    while (to < placed.length && placed[to]!.was === undefined && placed[to]!.other === undefined) to++
    placed.splice(to, 0, next!)
  })

  // Each took out what the other kept: a deck has at least one slide.
  if (placed.length === 0) return { text: mine, clashed: true }
  const text = placed.map((slide, at) => {
    const starts = at === 0 && front === '' ? slide.text : opened(slide.text)
    if (at < placed.length - 1) return `${closed(starts)}---\n`
    return slide.last && starts.endsWith('\n') ? starts : last(starts)
  }).join('')
  return { text: front + text, clashed }
}

/** The new slides that both sides added at the same place and that say nearly the same: each is one slide. */
function twinsOf(here: readonly number[], there: readonly number[], own: readonly string[], other: readonly string[]): Map<number, number> {
  const added = (pairs: readonly number[], texts: readonly string[]) => {
    const after = new Map<number, number[]>()
    let slide = -1
    texts.forEach((_, at) => {
      const from = pairs.indexOf(at)
      if (from >= 0) slide = from
      else after.set(slide, [...after.get(slide) ?? [], at])
    })
    return after
  }
  const others = added(there, other)
  return new Map([...added(here, own)].flatMap(([after, mine]) => {
    const its = others.get(after) ?? []
    return align(mine.length, its.length, (i, j) => {
      const [one, two] = [own[mine[i]!]!, other[its[j]!]!]
      const share = one === two ? 2 : alike(wordsOf(one), wordsOf(two))
      return share >= MOVED ? share : 0
    }).map(([i, j]) => [mine[i]!, its[j]!] as const)
  }))
}
