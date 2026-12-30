/**
 * The last words of a page, for a tab that goes away while they are on their way to the device's copy (THU-1435).
 *
 * The SDK keeps changes in a store that needs a moment, and a tab that is closed or goes to another page does not give
 * it. This note is written in the same instant. The page takes it back when it is opened again, and it is gone after.
 */
export interface Words {
  /** The page's text before these words. */
  base: string
  mine: string
}

export interface LeftWords {
  leave: (page: string, words: Words) => void
  /** The words left on this page, once: after this they are the page's to keep. */
  take: (page: string) => Words | undefined
  forget: () => void
}

export function leftWords(persona: string, storage: () => Storage = () => globalThis.localStorage): LeftWords {
  const name = `folio-docs-left:${persona}`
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
    take: (page) => {
      const { [page]: words, ...rest } = read()
      if (words !== undefined) write(rest)
      return words
    },
    forget: () => write({}),
  }
}
