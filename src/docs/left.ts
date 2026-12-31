/**
 * The last words of a page, for a tab that goes away while they are on their way to the device's copy (THU-1435).
 *
 * The SDK keeps changes in a store that needs a moment, and a tab that is closed or goes to another page does not give
 * it. This note is written in the same instant. It goes once the page has the words, or once it was offered.
 */
export interface Words {
  /** What the page said before these words: first the text that was surely kept, then those that may have been. */
  from: string[]
  mine: string
}

export interface LeftWords {
  leave: (page: string, words: Words) => void
  /** Every page with a note, by the address or key it had when it was left. */
  all: () => [page: string, words: Words][]
  drop: (page: string) => void
  forget: () => void
}

/** Where the browser keeps the notes of one persona. Folio takes them away on a disconnect, whichever part is open. */
export const leftKey = (persona: string) => `folio-docs-left:${persona}`

export function leftWords(persona: string, storage: () => Storage = () => globalThis.localStorage): LeftWords {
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
  return {
    leave: (page, words) => write({ ...read(), [page]: words }),
    all: () => Object.entries(read()),
    drop: (page) => {
      const { [page]: words, ...rest } = read()
      if (words !== undefined) write(rest)
    },
    forget: () => write({}),
  }
}
