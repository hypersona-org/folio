/**
 * The to-do lines typed in a page whose to-do is not stored yet. A line links to its to-do by address, and a to-do has
 * none until Hypersona stored it: without a connection that can be long after the page was left, or Folio was closed
 * (HYP-472). So each line waits here, and the page gets its link whenever the address is there. A disconnect takes the
 * notes away, whichever part is open.
 */
export interface WaitingLine {
  /** The page it is on, by the address or key it had then. */
  page: string
  /** The key of the to-do on this device. */
  todo: string
  /** What the to-do was called when it was added. */
  name: string
  /** What the line says since. */
  text: string
}

export interface WaitingLines {
  add: (line: string, waiting: WaitingLine) => void
  all: () => [line: string, waiting: WaitingLine][]
  /** The person changed the line while it waits. */
  says: (line: string, text: string) => void
  drop: (line: string) => void
  /** Takes every note away, and takes no new one. */
  forget: () => void
}

export const linesKey = (persona: string) => `folio-docs-lines:${persona}`

export function waitingLines(persona: string, storage: () => Storage = () => globalThis.localStorage): WaitingLines {
  const name = linesKey(persona)
  // Where the browser keeps nothing for this site, the lines of this tab still get their links.
  let here: Record<string, WaitingLine> = {}
  let keeps = true
  const read = (): Record<string, WaitingLine> => {
    if (!keeps) return here
    try {
      return JSON.parse(storage().getItem(name) ?? '{}') as Record<string, WaitingLine>
    }
    catch {
      return here
    }
  }
  const write = (all: Record<string, WaitingLine>) => {
    here = all
    try {
      if (Object.keys(all).length === 0) storage().removeItem(name)
      else storage().setItem(name, JSON.stringify(all))
      keeps = true
    }
    catch {
      keeps = false
    }
  }
  let forgotten = false
  return {
    add: (line, waiting) => {
      if (!forgotten) write({ ...read(), [line]: waiting })
    },
    all: () => Object.entries(read()),
    says: (line, text) => {
      const all = read()
      if (all[line] !== undefined && all[line].text !== text) write({ ...all, [line]: { ...all[line], text } })
    },
    drop: (line) => {
      const { [line]: waiting, ...rest } = read()
      if (waiting !== undefined) write(rest)
    },
    forget: () => {
      forgotten = true
      write({})
    },
  }
}
