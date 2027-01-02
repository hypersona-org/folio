import { found } from '@/suite/switcher'
import type { Person } from './library'
import type { Folder, Page } from './pages'

// Links from one page to another (round v342, screens 2 to 4). In the file such a link is plain Markdown: the page's title,
// linked to its address in Hypersona, so another app or an assistant can follow it too.

/** A page that can be linked to: it has an address. */
export interface PageLink {
  id: string
  title: string
  icon?: string
  /** The folder it is in, which tells two pages of one name apart. */
  within?: string
}

/** The `@` that was typed and the letters after it, when that is what stands before the caret. */
const ASKED = /(?:^|[\s([{/"'“‘«–—-])@([^\s@][^@\n]{0,30})?$/u

/** What was typed after an `@` right before the caret, or undefined. An `@` inside a word belongs to an email address. */
export function atQuery(before: string): string | undefined {
  const match = ASKED.exec(before)
  return match === null ? undefined : (match[1] ?? '').trim()
}

/** One choice in the list under an `@`. */
export type AtChoice = { page: PageLink } | { person: Person }

/** As many pages, and as many people, as the list holds without becoming one to search in. */
const MOST = 5

/**
 * The pages and the people of the list under an `@`, in the order they are given. A name that starts with what was typed
 * comes before one that only has it in the middle.
 */
export function atChoices(query: string, pages: readonly PageLink[], people: readonly Person[]): { pages: PageLink[], people: Person[] } {
  const asked = query.toLocaleLowerCase()
  const first = <T>(things: readonly T[], name: (thing: T) => string) => {
    const named = things.filter(thing => found(name(thing), query))
    const starts = (thing: T) => name(thing).toLocaleLowerCase().startsWith(asked)
    return [...named.filter(starts), ...named.filter(thing => !starts(thing))].slice(0, MOST)
  }
  return { pages: first(pages, page => page.title), people: first(people, person => person.name) }
}

/** The pages that can be linked to: every stored one. */
export function linkable(pages: readonly Page[], folders: readonly Folder[]): PageLink[] {
  const titles = new Map(folders.map(folder => [folder.container, folder.title]))
  return pages.flatMap((page) => {
    if (page.resource === undefined) return []
    const within = page.folder === undefined ? undefined : titles.get(page.folder)
    return [{ id: page.resource, title: page.title, ...(page.details.icon ? { icon: page.details.icon } : {}), ...(within === undefined ? {} : { within }) }]
  })
}

/**
 * The address of a page in Folio, which Copy link gives. The person's own pages open in Docs; for someone the page is shared
 * with, Docs sends it on to the part that shows what others share (`ofSomeoneElse`).
 */
export const linkTo = (docs: string, resource: string) => `${docs}#${encodeURIComponent(resource)}`

/** The address in Hypersona that a link names: the link itself, or the page a link into Folio opens. */
export function addressIn(href: string, docs: string | undefined): string {
  if (docs === undefined || !href.startsWith(`${docs}#`)) return href
  try {
    return decodeURIComponent(href.slice(docs.length + 1))
  }
  catch {
    return href
  }
}

/** True for an address in the storage of another persona than this one: a page there is not among the person's own. */
export const ofSomeoneElse = (address: string, base: string, persona: string): boolean =>
  address.startsWith(`${base}/p/`) && !address.startsWith(`${base}/p/${persona}/`)

/** What the address of the tab names after its `#`: nothing when that is no valid text. */
export function namedIn(hash: string): string {
  try {
    return decodeURIComponent(hash.slice(1))
  }
  catch {
    return ''
  }
}
