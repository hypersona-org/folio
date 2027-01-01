import type { Block } from '../docs/merge'
import { merge, mergeBlocks } from '../docs/merge'
import { closed, last, opened } from './arrange'
import { parseDeck } from './deck'

export interface MergedDeck {
  text: string
  /** True when both changed the same text, or one changed a slide the other took out. This device's stays. */
  clashed: boolean
}

/** The slides of a deck as blocks, without the empty lines around them. */
const slidesOf = (markdown: string): Block[] => parseDeck(markdown).slides.map(slide => ({ text: slide.text.trim(), gap: 1 }))

/**
 * Merges two versions of a deck that both grew from `base`: the one on this device and the one another app stored. It
 * works per slide, and within a slide both changed per block, as a page is merged. Slides first, since every line that
 * parts two slides is the same: block by block, two new slides could become one.
 */
export function mergeDecks(base: string, mine: string, theirs: string): MergedDeck {
  const [was, own, other] = [base, mine, theirs].map(each => parseDeck(each).frontMatter) as [string, string, string]
  const front = own === was ? other : own
  const { blocks, clashes } = mergeBlocks(slidesOf(base), slidesOf(mine), slidesOf(theirs))
  // A slide keeps the empty lines around it too: a line that moves without need ends the typing in it.
  const whole = new Map([theirs, mine].flatMap(each => parseDeck(each).slides.map(slide => [slide.text.trim(), slide.text] as const)))
  const slides = blocks.map(block => whole.get(block.text)!)
  let clashed = own !== was && other !== was && own !== other
  for (const clash of clashes) {
    if (clash.gone) {
      clashed = true
      continue
    }
    const slide = slides[clash.after]!
    const merged = merge(clash.was, slide.trim(), clash.theirs)
    slides[clash.after] = slide.slice(0, slide.length - slide.trimStart().length) + merged.text.trim() + slide.slice(slide.trimEnd().length)
    clashed ||= merged.clashes.length > 0
  }
  const text = slides.map((slide, at) => {
    const starts = at === 0 && front === '' ? slide : opened(slide)
    if (at < slides.length - 1) return `${closed(starts)}---\n`
    return starts.endsWith('\n') ? starts : last(starts)
  }).join('')
  return { text: front + text, clashed }
}
