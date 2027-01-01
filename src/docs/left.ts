import type { Row, Synced } from '@hypersona-org/sdk/sync'
import { rowNamed } from '@/suite/held'
import { markdownOf } from './frontmatter'
import { hasWords } from './merge'
import type { Body } from './pages'

/**
 * The words of a page that may be nowhere else once the person leaves it. There are two ways to lose them:
 *
 * - The tab goes away while they are on their way to the device's copy (THU-1435). The SDK keeps changes in a store that
 *   needs a moment, and a tab that is closed or goes to another page does not give it. This note is written in the same
 *   instant. It goes once the page has the words, or once it was offered.
 * - Hypersona refuses the save (HYP-433). They are on the open page only then, and what is stored takes their place.
 */
export interface Words {
  /**
   * What the device's copy said before these words: first the text it surely had, then those it may have had. Empty for
   * words the device has.
   */
  from: string[]
  mine: string
  /** What Hypersona surely had before these words, which can be older than `from`. Left out when it is not known. */
  stored?: string
  /** True for words the device has, whose save is under way or refused: they count only when it turns out refused. */
  unsaved?: true
}

export interface LeftWords {
  leave: (page: string, words: Words) => void
  /** Every page with a note, by the address or key it had when it was left. */
  all: () => [page: string, words: Words][]
  drop: (page: string) => void
  /** Takes every note away, and takes no new one: the page that closes after a disconnect has nothing to leave. */
  forget: () => void
}

/** How long the device may need to keep a change, in ms: well over what it took in a browser, some 200. */
export const DEVICE_TIME = 2000

/** Where the browser keeps the notes of one persona. Folio takes them away on a disconnect, whichever part is open. */
export const leftKey = (persona: string) => `folio-docs-left:${persona}`

/** Whether a page that says `now` misses words that only the note has. Those of an unsaved note are on the device too. */
export const onlyInNote = (words: Words, now: string) => words.unsaved !== true && !hasWords(now, words.from, words.mine)

/**
 * Drops the notes of pages that have their words. `first`: this is the device's own copy as it was, before anything
 * newer is read. Words it has whose save still waits can be refused, so that note stays until they are stored. Later
 * only what is stored counts, also what another tab stored.
 */
function dropKept(left: LeftWords, pages: Synced<Body>, first: boolean): void {
  for (const [name, words] of left.all()) {
    const row = rowNamed(pages, name) as Row<Body> | undefined
    if (row === undefined) continue
    const saved = pages.status(row.key) === 'synced'
    if (words.unsaved) {
      if (saved) left.drop(name)
    }
    else if ((first || saved) && hasWords(markdownOf(row.data.body ?? ''), words.from, words.mine)) {
      if (saved) left.drop(name)
      else left.leave(name, { ...words, unsaved: true })
    }
  }
}

/**
 * Lets each note go as soon as its words are stored, whichever part of Folio has this copy of the pages open. One that
 * stayed would be held against a page that moved on, and bring back words that were taken out elsewhere since.
 */
export function followNotes(left: LeftWords, pages: Synced<Body>): () => void {
  let read = false
  const look = () => { if (read) dropKept(left, pages, false) }
  pages.ready.then(() => {
    dropKept(left, pages, true)
    read = true
  }, () => undefined)
  const rows = pages.rows.subscribeChanges(look)
  const status = pages.onStatus(look)
  // Another tab was closed and left a note, while this one may have its words already.
  globalThis.addEventListener?.('storage', look)
  return () => {
    read = false
    rows.unsubscribe()
    status()
    globalThis.removeEventListener?.('storage', look)
  }
}

export function leftWords(persona: string, storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = () => globalThis.localStorage): LeftWords {
  const name = leftKey(persona)
  const read = (): Record<string, Words> => {
    try {
      return JSON.parse(storage().getItem(name) ?? '{}') as Record<string, Words>
    }
    catch {
      return {}
    }
  }
  const write = (all: Record<string, Words>) => {
    try {
      if (Object.keys(all).length === 0) storage().removeItem(name)
      else storage().setItem(name, JSON.stringify(all))
    }
    catch {
      // The browser keeps nothing for this site, or has no room: the SDK's own copy is all there is.
    }
  }
  let forgotten = false
  return {
    leave: (page, words) => {
      if (!forgotten) write({ ...read(), [page]: words })
    },
    all: () => Object.entries(read()),
    drop: (page) => {
      const { [page]: words, ...rest } = read()
      if (words !== undefined) write(rest)
    },
    forget: () => {
      forgotten = true
      write({})
    },
  }
}
