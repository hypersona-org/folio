import type { Page } from './pages'

// Pages in pages (round v326, screen 1.2; docs 1.3.0). A page says which page it is in. That page can be deleted or not
// be read here, and two devices can each put one in the other: no page may go out of sight for it.

export interface Tree {
  /** The page it is in. Undefined at the top. */
  above: (page: Page) => Page | undefined
  /** The pages in it, by their place, then by title. */
  within: (page: Page) => Page[]
  /** Every page above it, the top one first. */
  path: (page: Page) => Page[]
  /** Every page in it, and in those, as the sidebar lists them. */
  below: (page: Page) => Page[]
  /** With pages that are in each other in a round: the one to take out, so that `page` can go into `into`. */
  closes: (page: Page, into: Page) => Page | undefined
}

/** The tree of `pages`, which come sorted by title. */
export function treeOf(pages: readonly Page[]): Tree {
  const named = new Map<string, Page>()
  for (const page of pages) {
    named.set(page.key, page)
    if (page.resource !== undefined) named.set(page.resource, page)
  }
  const said = (page: Page) => page.inside === undefined ? undefined : named.get(page.inside)
  // Pages that are in each other in a round are all at the top: which of them was put there last, no one can say.
  const round = (page: Page) => {
    const seen = new Set<Page>()
    for (let up = said(page); up !== undefined && !seen.has(up); up = said(up)) {
      if (up.key === page.key) return true
      seen.add(up)
    }
    return false
  }
  const parents = new Map<string, Page>()
  const children = new Map<string, Page[]>()
  for (const page of pages) {
    const parent = said(page)
    if (parent === undefined || round(page)) continue
    parents.set(page.key, parent)
    children.set(parent.key, [...children.get(parent.key) ?? [], page])
  }
  const place = (page: Page) => page.position ?? Number.MAX_SAFE_INTEGER
  for (const list of children.values()) list.sort((a, b) => place(a) - place(b))
  const above = (page: Page) => parents.get(page.key)
  const within = (page: Page) => children.get(page.key) ?? []
  const path = (page: Page): Page[] => {
    const parent = above(page)
    return parent === undefined ? [] : [...path(parent), parent]
  }
  const below = (page: Page): Page[] => within(page).flatMap(each => [each, ...below(each)])
  const closes = (page: Page, into: Page): Page | undefined => {
    const top = path(into)[0] ?? into
    const seen = new Set<Page>()
    for (let up = said(top); up !== undefined && !seen.has(up); up = said(up)) {
      if (up.key === page.key) return top
      seen.add(up)
    }
    return undefined
  }
  return { above, within, path, below, closes }
}

/** The place after the last page in a page. */
export const placeAfter = (pages: readonly Page[]) => Math.max(-1, ...pages.map(page => page.position ?? -1)) + 1

/** Whether `page` can go into `into`: not into itself, nor into a page that is in it. */
export const fits = (tree: Tree, page: Page, into: Page) => page.key !== into.key && !tree.path(into).some(up => up.key === page.key)

/** Where the browser keeps which pages are folded in the sidebar. A disconnect takes it away. */
export const foldedKey = (persona: string) => `folio-docs-folded:${persona}`

export function readFolded(persona: string): Set<string> {
  try {
    const kept: unknown = JSON.parse(globalThis.localStorage.getItem(foldedKey(persona)) ?? '[]')
    return new Set(Array.isArray(kept) ? kept.filter((name): name is string => typeof name === 'string') : [])
  }
  catch {
    return new Set()
  }
}

export function keepFolded(persona: string, folded: ReadonlySet<string>): void {
  try {
    if (folded.size === 0) globalThis.localStorage.removeItem(foldedKey(persona))
    else globalThis.localStorage.setItem(foldedKey(persona), JSON.stringify([...folded]))
  }
  catch {
    // Storage is full or closed: the pages then fold for this visit only.
  }
}
