/**
 * Find (round v326; before that the quick switcher of v59): one box that finds the person's things by their names and
 * their words and offers what can be made, opened with Ctrl or Cmd K or the Find row of the sidebar.
 */
export interface SwitcherItem {
  /** Unique within the list, and stable while the person types. */
  id: string
  title: string
  /** Shown at the right in grey: where the thing is, or what kind it is. */
  hint?: string
  /** The sign of its kind, or a plus for something to make. */
  icon: 'home' | 'page' | 'todos' | 'list' | 'deck' | 'spark' | 'plus' | 'keys' | 'sun' | 'moon'
  /** A page's own icon, an emoji, in place of the sign. */
  face?: string
  /** Another app: the row is a link, so a new tab works as for any link. */
  href?: string
  /** What Enter or a click does. A row with `href` navigates instead. */
  run?: () => void
  /** The address that opens this thing in the app, for Ctrl or Cmd with Enter: a new tab. */
  address?: string
  /** The key that does the same without the switcher, shown at the right of the row. */
  keys?: string
}

/** The group of what can be done: it stands after what was found. */
export const DO = 'Do'

export interface SwitcherGroup {
  label: string
  items: SwitcherItem[]
}

/** What a part offers for what was typed. An empty query asks for the things to jump to and the actions. */
export type Finder = (query: string) => SwitcherGroup[]

const words = (text: string) => text.toLowerCase().split(/\s+/).filter(word => word !== '')

/** True when every typed word is in the title, in any order and any case. Nothing typed finds everything. */
export function found(title: string, query: string): boolean {
  const lower = title.toLowerCase()
  return words(query).every(word => lower.includes(word))
}

/** The title cut into runs, the typed words marked, so the list can show them in bold. */
export function marked(title: string, query: string): { text: string, hit: boolean }[] {
  const lower = title.toLowerCase()
  const hits = new Array<boolean>(title.length).fill(false)
  for (const word of words(query)) {
    for (let at = lower.indexOf(word); at !== -1; at = lower.indexOf(word, at + word.length)) hits.fill(true, at, at + word.length)
  }
  const runs: { text: string, hit: boolean }[] = []
  for (let index = 0; index < title.length; index++) {
    const last = runs.at(-1)
    if (last !== undefined && last.hit === hits[index]) last.text += title[index]
    else runs.push({ text: title[index]!, hit: hits[index]! })
  }
  return runs
}

const SIGNS: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"' }

/** A text without the marks of Markdown and the tags of a toggle. */
const plain = (text: string) => text
  .replace(/<\/?(?:details|summary)(?: open)?>/g, ' ')
  .replace(/[#*_`>[\]()-]+/g, ' ')
  .replace(/&(?:amp|lt|gt|quot);/g, sign => SIGNS[sign]!)
  .replace(/\s+/g, ' ')
  .trim()

/**
 * The words around what was typed, for a thing found by its text and not by its name: `…onions and garlic go in…`.
 * Undefined when the text does not hold every typed word, or nothing was typed.
 */
export function excerpt(text: string, query: string, around = 22): string | undefined {
  // The marks go from both, so "follow-up" and "2027-02-01" are found as they are written.
  const typed = words(plain(query))
  const flat = plain(text)
  if (typed.length === 0 || !found(flat, typed.join(' '))) return undefined
  const at = flat.toLowerCase().indexOf(typed[0]!)
  const from = Math.max(0, flat.lastIndexOf(' ', Math.max(0, at - around)))
  const cut = flat.indexOf(' ', at + typed[0]!.length + around)
  const to = cut === -1 ? flat.length : cut
  return `“${from > 0 ? '…' : ''}${flat.slice(from, to).trim()}${to < flat.length ? '…' : ''}”`
}

/** How many things of a kind Find shows. */
export const MOST = 8

/**
 * The things that were found for what was typed: those with that name first, then those that only say it, each with the
 * words around it. Otherwise they keep their order. Every part finds in this way, so a thing stands at the same place
 * whichever part is open.
 */
export function matches<T>(things: readonly T[], query: string, name: (thing: T) => string, text: (thing: T) => string): { thing: T, inside?: string }[] {
  const named: { thing: T }[] = []
  const saying: { thing: T, inside: string }[] = []
  for (const thing of things) {
    if (found(name(thing), query)) {
      named.push({ thing })
      continue
    }
    const inside = excerpt(text(thing), query)
    if (inside !== undefined) saying.push({ thing, inside })
  }
  return [...named, ...saying]
}

/** Where the browser keeps what was opened last in one part. A disconnect in any part takes it away. */
export const recentKey = (part: string) => `folio.recent.${part}`

/**
 * What was opened last in this app on this device, newest first, for the Recent group. A convenience of this browser
 * only: when its storage is closed the things keep the order the app gives them.
 */
export function recents(part: string, storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = safeStorage()) {
  const key = recentKey(part)
  const read = (): string[] => {
    try {
      const kept: unknown = JSON.parse(storage?.getItem(key) ?? '[]')
      return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === 'string') : []
    }
    catch {
      return []
    }
  }
  return {
    ids: read,
    touch(id: string): void {
      try {
        storage?.setItem(key, JSON.stringify([id, ...read().filter(each => each !== id)].slice(0, 20)))
      }
      catch {
        // Storage is full or closed: Recent stays as it was.
      }
    },
    /** The items opened before first, newest first, then the others as they came. */
    sort<T>(items: readonly T[], idOf: (item: T) => string): T[] {
      const order = read()
      const rank = (item: T) => {
        const at = order.indexOf(idOf(item))
        return at === -1 ? order.length : at
      }
      return items.map((item, index) => ({ item, index })).sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index).map(each => each.item)
    },
  }
}

function safeStorage(): Storage | undefined {
  try {
    return globalThis.localStorage
  }
  catch {
    return undefined
  }
}

/** The address of a thing of this app: the page's own address with the thing after the #. */
export function addressOf(id: string): string | undefined {
  if (typeof window === 'undefined') return undefined
  return `${window.location.pathname}${window.location.search}#${encodeURIComponent(id)}`
}

/** Ctrl K on Windows and Linux, Cmd K on a Mac: the label of the shortcut for this device. */
export function shortcutLabel(platform: string = globalThis.navigator?.platform ?? ''): string {
  return /mac|iphone|ipad/i.test(platform) ? '⌘K' : 'Ctrl K'
}
