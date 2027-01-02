import type { FileData, FileKind } from '@hypersona-org/sdk'
import type { Folder as SyncedFolder, Row } from '@hypersona-org/sdk/sync'
import type { Details } from './details'
import { NO_TITLE, shownIcon, shownTitle } from './details'
import type { PageFront } from './frontmatter'
import { markdownOf, parse } from './frontmatter'
import type { LinkedDeck } from './links'
import { COVER, DECK, ICON, INSIDE, MENTIONS, PAGE, POSITION, TITLE } from './vocab'

// A page as it is stored and as Folio shows it, for Docs itself and for the sidebar of the other parts.

/** A page: one Markdown file of the Document kind. */
export interface Page {
  /** Stays the same from the moment the page is added: its address once stored, a temporary key before. */
  key: string
  /** The stored file, once the server has it. Suggestions name the page by it. */
  resource?: string
  /** The folder the page is in: a folder's key, `HOME_KEY` for the Docs folder itself, or undefined outside it. */
  folder?: string
  /** The page this one is in, by its key or address, as it was stored. `treeOf` says whether that page is there. */
  inside?: string
  /** Its place among the pages of that page. */
  position?: number
  title: string
  details: Details
}

export interface Folder {
  /** The folder's key: its address once stored. */
  container: string
  title: string
}

/** The key `Page.folder` holds for a page directly in the Docs folder. */
export const HOME_KEY = 'home'

export type PageFields = { title: string, mentions: string[], image: string, icon: string, page: string, position: number }
export type Body = FileData<PageFields>

/**
 * A Folio Docs page as a file: Markdown, with its title, mentions, cover and icon in its metadata. The cover is
 * `schema:image` (a picture's IRI) and the icon `doc:icon` (an emoji), both declared since docs 1.1.0. The title, icon
 * and cover are in the file's front matter too, for a person the page is shared with (THU-1181, `frontmatter.ts`). The
 * page it is in is not: that is how the owner keeps their pages.
 */
export const documentKind: FileKind<PageFields> = {
  iri: PAGE,
  name: 'Document',
  mediaType: 'text/markdown',
  details: {
    title: { iri: TITLE, kind: 'string', required: false, minLength: 1 },
    mentions: { iri: MENTIONS, kind: 'iri', required: false, many: true },
    image: { iri: COVER, kind: 'iri', required: false },
    icon: { iri: ICON, kind: 'string', required: false, minLength: 1 },
    page: { iri: INSIDE, kind: 'iri', required: false },
    position: { iri: POSITION, kind: 'integer', required: false },
  },
}

/**
 * The page's title, icon and cover: from the metadata first, where an assistant or another app sets them and which
 * Hypersona's own lists and search use, and from the file's front matter where the metadata has none (a page shared
 * with the person, whose metadata stays closed, or a file from another app). The next save writes them into the file.
 */
export function frontOf(row: Row<Body> | undefined): PageFront {
  if (row === undefined) return {}
  const { fields } = parse(row.data.body ?? '')
  const pick = (key: keyof PageFront, stored: string | undefined) => {
    const value = stored !== undefined && stored !== '' ? stored : fields[key]
    return value === undefined || value === '' ? {} : { [key]: value }
  }
  return { ...pick('title', row.data.title), ...pick('icon', row.data.icon), ...pick('image', row.data.image) }
}

/** The page a stored file is. `shown` gives the key the app knows a row by, where that is another than its own. */
export function pageOf(row: Row<Body>, shown: (key: string) => string = key => key): Page {
  const front = frontOf(row)
  const details: Details = {
    ...(front.title === undefined ? {} : { title: front.title }),
    mentions: row.data.mentions ?? [],
    ...(front.image === undefined ? {} : { cover: front.image }),
    ...shownIcon(front.icon),
  }
  const folder = row.elsewhere ? undefined : row.folder === undefined ? HOME_KEY : shown(row.folder)
  return {
    key: shown(row.key),
    ...(row.resource === undefined ? {} : { resource: row.resource }),
    ...(folder === undefined ? {} : { folder }),
    ...(row.data.page === undefined ? {} : { inside: shown(row.data.page) }),
    ...(row.data.position === undefined ? {} : { position: row.data.position }),
    title: shownTitle(details, markdownOf(row.data.body)),
    details,
  }
}

const BLANK = 'new'

/** A page the person opened and did not write on yet: it is on the screen only, and made with the first letter. */
export const blankPage = (folder: string, inside?: Page): Page => ({ key: BLANK, folder, ...(inside === undefined ? {} : { inside: inside.key }), title: NO_TITLE, details: { mentions: [] } })
export const isBlank = (page: Page) => page.key === BLANK

/** What a link to a new page ends with, and the title it gives, from Find in another part. */
export const newPageHash = (title = '') => title === '' ? `#${BLANK}` : `#${BLANK}=${encodeURIComponent(title)}`
export function newPageIn(hash: string): string | undefined {
  if (hash === newPageHash()) return ''
  const start = `${newPageHash()}=`
  if (!hash.startsWith(start)) return undefined
  try {
    return decodeURIComponent(hash.slice(start.length)).trim()
  }
  catch {
    return ''
  }
}

/** The folders of Docs, by name. */
export function foldersOf(folders: readonly SyncedFolder[], shown: (key: string) => string = key => key): Folder[] {
  return folders
    .map(folder => ({ container: shown(folder.key), title: folder.title || 'Untitled folder' }))
    .sort((a, b) => a.title.localeCompare(b.title))
}

export type DeckBody = FileData<{ title: string }>

/** A Folio Slides deck as the other parts read it: its title, and its words for Find. */
export const deckKind: FileKind<{ title: string }> = {
  iri: DECK,
  name: 'Deck',
  mediaType: 'text/markdown',
  details: {
    title: { iri: TITLE, kind: 'string', required: false, minLength: 1 },
  },
}

/** The stored decks, by title. */
export function linkedDecks(rows: readonly Row<DeckBody>[]): LinkedDeck[] {
  const named = (row: Row<DeckBody>) => {
    const title = row.data.title ?? shownTitle({ mentions: [] }, row.data.body)
    return title === NO_TITLE ? 'Untitled deck' : title
  }
  return rows
    .map(row => ({ id: row.resource ?? row.key, title: named(row) }))
    .sort((a, b) => a.title.localeCompare(b.title))
}
