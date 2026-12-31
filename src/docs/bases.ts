/**
 * The text both sides started from, for a page that changed on this device and in another app at the same time. Docs
 * needs it to merge the two, and the SDK tells it only to the part that sends the page, which can be any part of Folio.
 * So that part notes it here. A disconnect takes the notes away, whichever part is open.
 */
export interface ClashBases {
  /** Notes what both sides started from, when this device's text `mine` clashed. */
  note: (page: string, base: string, mine: string) => void
  /** What both sides started from. Undefined when that is not known for the text this device has now. */
  of: (page: string, mine: string) => string | undefined
  drop: (page: string) => void
  /** Takes every note away, and takes no new one: an answer can still come in after a disconnect. */
  forget: () => void
}

/** What the browser keeps of one page: the text both started from, and the last text of this device that clashed. */
interface Kept {
  base: string
  mine: string
}

export const basesKey = (persona: string) => `folio-docs-bases:${persona}`

export function clashBases(persona: string, storage: () => Storage = () => globalThis.localStorage): ClashBases {
  const name = basesKey(persona)
  const read = (): Record<string, Kept> => {
    try {
      return JSON.parse(storage().getItem(name) ?? '{}') as Record<string, Kept>
    }
    catch {
      return {}
    }
  }
  const write = (all: Record<string, Kept>) => {
    try {
      if (Object.keys(all).length === 0) storage().removeItem(name)
      else storage().setItem(name, JSON.stringify(all))
    }
    catch {
      // The browser keeps nothing for this site, or has no room: Docs then keeps this device's text and offers the other.
    }
  }
  let forgotten = false
  return {
    note: (page, base, mine) => {
      if (forgotten) return
      const all = read()
      // Of several changes that waited, each starts from the one before it, and the first from what the other app had too.
      const first = all[page]?.mine === base ? all[page].base : base
      write({ ...all, [page]: { base: first, mine } })
    },
    of: (page, mine) => {
      const kept = read()[page]
      return kept?.mine === mine ? kept.base : undefined
    },
    drop: (page) => {
      const { [page]: kept, ...rest } = read()
      if (kept !== undefined) write(rest)
    },
    forget: () => {
      forgotten = true
      write({})
    },
  }
}
