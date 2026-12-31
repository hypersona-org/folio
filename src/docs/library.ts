import { reactive } from 'vue'
import type { Client, FileData, FileKind } from '@hypersona-org/sdk'
import { LwsError } from '@hypersona-org/sdk'
import type { Folder as SyncedFolder, Row, Synced, SyncOptions, SyncStatus } from '@hypersona-org/sdk/sync'
import { openFileSync, openSync } from '@hypersona-org/sdk/sync'
import type { Person as StoredPerson } from '@/generated/person'
import { personShape } from '@/generated/person'
import type { Suggestion as StoredSuggestion } from '@/generated/suggestion'
import { suggestionShape } from '@/generated/suggestion'
import type { Todo as StoredTodo } from '@/generated/todo'
import { todoShape } from '@/generated/todo'
import type { Holder } from '@/suite/held'
import { rowNamed } from '@/suite/held'
import type { LinkedDeck, LinkedTodo, TaskList } from './links'
import { toggled, withDeck } from './links'
import type { Details } from './details'
import { shownTitle } from './details'
import { markdownOf, parse, withFront } from './frontmatter'
import type { PageFront } from './frontmatter'
import type { Reply, Suggestion } from './suggestions'
import { COVER, DECK, EARLIER_TODOS, HOME, ICON, MENTIONS, PAGE, TASKS_HOME, TITLE } from './vocab'

/** A page: one Markdown file of the Document kind. */
export interface Page {
  /** Stays the same from the moment the page is added: its address once stored, a temporary key before. */
  key: string
  /** The stored file, once the server has it. Suggestions name the page by it. */
  resource?: string
  /** The folder the page is in: a folder's key, `HOME_KEY` for the Docs folder itself, or undefined outside it. */
  folder?: string
  title: string
  details: Details
}

export interface Folder {
  /** The folder's key: its address once stored. */
  container: string
  title: string
}

/** A person from the people package, as a mention shows them. */
export interface Person {
  /** The person's node, the IRI a mention links to. */
  id: string
  resource: string
  name: string
}

/** An open page: its Markdown as this device holds it. */
export interface Opened {
  page: Page
  markdown: string
}

/** Where a page stands with the server, as the page shows it. */
export type SaveState = 'saved' | 'saving' | 'waiting' | 'failed' | 'conflict'

interface State {
  home: string
  folders: Folder[]
  pages: Page[]
  people: Person[]
  suggestions: Suggestion[]
  /** The to-dos of Folio Tasks, read live: a page links to them, and its to-do lines are some of them. */
  todos: LinkedTodo[]
  /** The lists of Folio Tasks, so a linked to-do can say where it comes from. */
  lists: TaskList[]
  /** The decks of Folio Slides a page can link to, read live. Docs never changes them. */
  decks: LinkedDeck[]
  /**
   * True once the to-dos and decks were read, or could not be. Until then a page shows without them, and a mention
   * that may be one of them is not yet called "Not shared with Folio".
   */
  linksRead: boolean
  /** Where each page stands with the server, by its key. */
  saves: Record<string, SaveState>
  /** True while the browser says it has no network. */
  offline: boolean
  loaded: boolean
}

/** Thrown when the server no longer accepts the app's token. */
export class LostAccess extends Error {}

/** The key `Page.folder` holds for a page directly in the Docs folder. */
export const HOME_KEY = 'home'

type PageFields = { title: string, mentions: string[], image: string, icon: string }
type Body = FileData<PageFields>

/**
 * A Folio Docs page as a file: Markdown, with its title, mentions, cover and icon in its metadata. The cover is
 * `schema:image` (a picture's IRI) and the icon `doc:icon` (an emoji), both declared since docs 1.1.0. The title, icon
 * and cover are in the file's front matter too, for a person the page is shared with (THU-1181, `frontmatter.ts`).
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
  },
}

/** A Folio Slides deck as Docs reads it: only its title, never its slides. */
const deckKind: FileKind<{ title: string }> = {
  iri: DECK,
  name: 'Deck',
  mediaType: 'text/markdown',
  details: {
    title: { iri: TITLE, kind: 'string', required: false, minLength: 1 },
  },
}

export interface LibraryOptions {
  /** Called when the server no longer accepts the app's token. Changes wait on this device until it connects again. */
  onLost?: () => void
  /** Replaces where the device copies and the outbox are kept, for tests. */
  sync?: Pick<SyncOptions<unknown>, 'store' | 'outbox' | 'leaderElection' | 'onlineDetector' | 'refreshEvery' | 'broadcast' | 'live'>
}

/**
 * The person's pages, folders, the people they can mention and the suggestions made to their pages, each kept on this
 * device by the SDK's offline-first sync. Pages live in folders inside the `Docs` folder at the storage root; a page
 * another app added elsewhere is listed too. Suggestions and people are read wherever they are: agents and other apps
 * make them, and Docs never creates either.
 */
export class Library {
  readonly state: State = reactive({ home: HOME_KEY, folders: [], pages: [], people: [], suggestions: [], todos: [], lists: [], decks: [], linksRead: false, saves: {}, offline: false, loaded: false })
  private readonly pages: Synced<Body>
  private readonly suggestions: Synced<StoredSuggestion>
  private readonly people: Synced<StoredPerson>
  private readonly todos: Synced<StoredTodo>
  private readonly decks: Synced<FileData<{ title: string }>>
  private readonly stops: (() => void)[] = []
  /** The page whose suggestions show. */
  private showing?: string
  /** The pages and folders made on this page, by the key they first had. */
  private readonly own = new Set<string>()
  /**
   * A page or folder made on this device is keyed by its address once the server has stored it (SDK 0.4.0). The app
   * keeps naming it by the key it first had, so the open page stays open and the cursor stays in it: this maps the
   * key a row has now to that first key. The SDK takes either key.
   */
  private readonly firstKeys = new Map<string, string>()
  /** The file each page grew from on this device, for a page whose text another app changed at the same time. */
  private readonly grewFrom = new Map<string, string>()
  /** The pages a held delete leaves out, by address or by key. */
  private readonly hidden = new Set<string>()
  /** The file each page was last written as on this device. */
  private readonly written = new Map<string, string>()

  constructor(client: Client, options: LibraryOptions = {}) {
    const shared = { onAuthRequired: () => options.onLost?.(), ...options.sync }
    this.pages = openFileSync(client, documentKind, {
      container: HOME,
      folders: true,
      ...shared,
      // Notes what both sides started from and leaves the question open: the page merges the two (THU-1434). Of several
      // changes of one page, the first started from the oldest text, which is what the other app had too.
      onConflict: ({ key, property, base }) => {
        if (property === 'body' && !this.grewFrom.has(key)) this.grewFrom.set(key, String(base ?? ''))
        return undefined
      },
    } as SyncOptions<Body>)
    this.suggestions = openSync(client, suggestionShape, { anywhere: true, ...shared } as SyncOptions<StoredSuggestion>)
    this.people = openSync(client, personShape, { anywhere: true, ...shared } as SyncOptions<StoredPerson>)
    // To-dos are read as Folio Tasks reads them: the home folder Hypersona has for them, the lists in it, and to-dos
    // anywhere else. The SDK finds that folder, whatever its title is: "Todos" when Hypersona made it, "To-dos" when
    // Folio Tasks did, before (THU-1220). A to-do line the person types in a page is added to the Inbox, directly in
    // that folder (round v56). Decks are only read: Folio Slides keeps them.
    this.todos = openSync(client, todoShape, { container: TASKS_HOME, folders: true, alsoReads: EARLIER_TODOS, ...shared } as SyncOptions<StoredTodo>)
    this.decks = openFileSync(client, deckKind, { anywhere: true, ...shared } as SyncOptions<FileData<{ title: string }>>)
    for (const synced of this.all()) {
      const rows = synced.rows.subscribeChanges(() => this.rebuild())
      this.stops.push(() => rows.unsubscribe(), synced.onStatus(() => this.rebuild()))
    }
    for (const synced of [this.pages, this.todos]) {
      const folders = synced.folders.subscribeChanges(() => this.rebuild())
      this.stops.push(() => folders.unsubscribe())
    }
    if (typeof window !== 'undefined') {
      const online = () => {
        this.state.offline = typeof navigator !== 'undefined' && navigator.onLine === false
        this.rebuild()
      }
      window.addEventListener('online', online)
      window.addEventListener('offline', online)
      this.stops.push(() => window.removeEventListener('online', online), () => window.removeEventListener('offline', online))
      this.state.offline = typeof navigator !== 'undefined' && navigator.onLine === false
    }
  }

  /**
   * Waits until the pages, people and suggestions can be shown: from this device, or else from the server. The to-dos
   * and decks pages link to fill in afterwards (`linksRead`). `kept` is called as soon as the pages are there: as this
   * device kept them, when it did, before anything newer is read.
   */
  async open(kept?: () => void): Promise<void> {
    // The linked reads get their handlers first: when a required read fails, for example because the person left the
    // page while it loaded, their failures are not left unhandled (iPhone Safari reports those as page errors).
    const links = Promise.all(this.linked().map(synced => optional(synced.ready).catch(() => undefined)))
    try {
      await Promise.all([this.pages.ready.then(() => {
        this.rebuild()
        kept?.()
      }), ...this.required().map(synced => synced.ready)])
    }
    catch (error) {
      throw error instanceof LwsError && error.status === 401 ? new LostAccess('The connection to Hypersona has ended') : error
    }
    this.state.loaded = true
    this.rebuild()
    // The to-dos and decks come after: they are read one by one, which takes seconds with a long to-do list, and the
    // pages do not wait for them. A 401 there reaches onLost through the sync's onAuthRequired.
    void links.then(() => {
      this.state.linksRead = true
      this.rebuild()
    })
  }

  /** Reads what changed on the server now. */
  async refresh(): Promise<void> {
    await Promise.all([
      ...this.required().map(synced => synced.refresh()),
      ...this.linked().map(synced => optional(synced.refresh())),
    ])
  }

  /** Reads the to-dos and lists of Folio Tasks now, for a person about to link one. A refused read leaves them empty. */
  async refreshTodos(): Promise<void> {
    await optional(this.todos.refresh())
  }

  /** Shows the suggestions made to one page, and reads what agents added since. */
  async refreshSuggestions(page: string | undefined): Promise<void> {
    this.showing = page
    this.rebuild()
    await this.suggestions.refresh()
  }

  /** The page's row, which the collection keeps under the key it has now. */
  private row(page: Page): Row<Body> | undefined {
    return this.pages.rows.get(this.pages.currentKey(page.key)) as Row<Body> | undefined
  }

  private shown(key: string): string {
    return this.firstKeys.get(key) ?? key
  }

  /** The key the app knows a page or folder by, for a key kept from before. */
  keyOf(key: string): string {
    return this.shown(this.pages.currentKey(key))
  }

  /** The page's Markdown as the editor shows it: without the front matter, which Docs keeps for itself. */
  read(page: Page): Opened {
    return { page, markdown: markdownOf(this.row(page)?.data.body ?? '') }
  }

  /** Where the page stands with the server. */
  status(page: Page): SaveState {
    const status: SyncStatus = this.pages.status(page.key)
    if (status === 'saving' && this.state.offline) return 'waiting'
    return status === 'synced' ? 'saved' : status
  }

  /** The server's reason when a change to the page was refused for good. */
  failure(page: Page): string | undefined {
    const failure = this.pages.failure(page.key)
    return failure === undefined ? undefined : failure.detail ?? `HTTP ${failure.status ?? ''}`.trim()
  }

  /**
   * This device's text of a page that another app changed at the same time, and the text both started from, which is
   * not known when the page was closed since. Undefined when the two did not both change the text.
   */
  clash(page: Page): { base?: string, mine: string } | undefined {
    const key = this.pages.currentKey(page.key)
    const mine = this.pages.conflict(key)?.mine.body
    if (typeof mine !== 'string') return undefined
    const base = this.grewFrom.get(key)
    return { mine: markdownOf(mine), ...(base === undefined ? {} : { base: markdownOf(base) }) }
  }

  /**
   * True while a change of this page's text turned out to clash and the page does not show yet what is stored: a later
   * change of it still waits, or the SDK has marked the clash and takes this device's text out of the row next.
   */
  clashing(page: Page): boolean {
    const key = this.pages.currentKey(page.key)
    if (this.pages.status(key) !== 'conflict') return this.grewFrom.has(key)
    const mine = this.pages.conflict(key)?.mine.body
    const shows = this.row(page)?.data.body
    return mine !== undefined && (shows === mine || shows === this.written.get(key))
  }

  /** Keeps what is stored after a change made elsewhere at the same time, and drops this device's copy of it. */
  keepStored(page: Page): void {
    this.grewFrom.delete(this.pages.currentKey(page.key))
    this.pages.dismiss(page.key)
  }

  /** Changes the page's Markdown on this device at once; the SDK stores it in the background. */
  save(page: Page, markdown: string): void {
    const row = this.row(page)
    this.write(page, { body: withFront(row?.data.body ?? '', frontOf(row), markdown) })
  }

  /** Changes page fields in the metadata and in the file's front matter at once. */
  private setFields(page: Page, change: Partial<Pick<PageFields, 'title' | 'image' | 'icon'>>): void {
    const row = this.row(page)
    const fields = { ...frontOf(row), ...change }
    this.write(page, { ...change, body: withFront(row?.data.body ?? '', fields) })
  }

  private write(page: Page, change: Partial<PageFields> & { body: string }): void {
    this.written.set(this.pages.currentKey(page.key), change.body)
    this.pages.update(page.key, change)
  }

  /**
   * Adds a page to a folder: an empty Markdown file of the Document kind, with its title in its metadata and its front
   * matter. The page shows its title above the text, so a heading in the body would show it twice.
   */
  create(folder: string, title: string): Page {
    const name = title.trim()
    const row = this.pages.insert({ body: withFront('', { title: name }), title: name }, folder === HOME_KEY ? {} : { folder })
    this.own.add(row.key)
    this.rebuild()
    return this.pageOf(row as Row<Body>)
  }

  createFolder(title: string): Folder {
    const made = this.pages.addFolder(title.trim())
    this.own.add(made.key)
    this.rebuild()
    return { container: made.key, title: made.title }
  }

  rename(page: Page, title: string): void {
    this.setFields(page, { title: title.trim() })
  }

  /** Sets the page's cover, a picture's IRI, or takes it off, in the metadata and the front matter. */
  setCover(page: Page, cover: string | undefined): void {
    this.setFields(page, { image: cover })
  }

  /** Sets the page's icon, an emoji, or takes it off, in the metadata and the front matter. */
  setIcon(page: Page, icon: string | undefined): void {
    this.setFields(page, { icon: icon?.trim() || undefined })
  }

  /** Records that the page mentions a person, in the page's metadata. */
  mention(page: Page, person: Person): void {
    const mentions = this.row(page)?.data.mentions ?? []
    if (mentions.includes(person.id)) return
    this.pages.update(page.key, { mentions: [...mentions, person.id] })
  }

  /** Links a to-do to the page, or unlinks it, in the page's mentions. The to-do itself is not changed. */
  linkTodo(page: Page, todo: string, on: boolean): void {
    const mentions = this.row(page)?.data.mentions ?? []
    const next = toggled(mentions, todo, on)
    if (next.join(' ') !== mentions.join(' ')) this.pages.update(page.key, { mentions: next })
  }

  /**
   * Adds a to-do the person typed as a line in a page to the Folio Tasks Inbox (round v56). Answers its address once
   * the server has stored it, which waits while the device is offline; the line links to it from then on.
   */
  async addTodo(name: string): Promise<string | undefined> {
    const row = this.todos.insert({ name: name.trim(), actionStatus: 'PotentialActionStatus', dateCreated: new Date().toISOString() })
    this.rebuild()
    await this.todos.flush()
    const resource = (this.todos.rows.get(this.todos.currentKey(row.key)) as Row<StoredTodo> | undefined)?.resource
    // Refused for good, as with a grant from before Docs asked to add to-dos: the line stays as it is.
    if (resource === undefined && this.todos.failure(row.key) !== undefined) {
      this.todos.dismiss(row.key)
      this.rebuild()
    }
    return resource
  }

  /**
   * Ticks a to-do off, or brings it back, from its line in a page. It takes the group of statuses too, as Folio Tasks
   * does, and drops the link to one status of a list: Folio Tasks then shows it in the first status of that group.
   */
  setTodoDone(todo: string, done: boolean): void {
    const row = this.todoRow(todo)
    if (row === undefined || (row.data.actionStatus === 'CompletedActionStatus') === done) return
    this.todos.update(row.key, {
      actionStatus: done ? 'CompletedActionStatus' : 'PotentialActionStatus',
      statusGroup: done ? 'CompletedActionStatus' : 'PotentialActionStatus',
      status: undefined,
      endTime: done ? new Date().toISOString() : undefined,
    } as Partial<StoredTodo>)
  }

  /** Renames a to-do after the person changed its line in a page. */
  renameTodo(todo: string, name: string): void {
    const row = this.todoRow(todo)
    const clean = name.trim()
    if (row === undefined || clean === '' || row.data.name === clean) return
    this.todos.update(row.key, { name: clean })
  }

  /** Sets a to-do's due date, or takes it away, from the menu on its line. */
  setTodoDue(todo: string, due: string | undefined): void {
    const row = this.todoRow(todo)
    if (row !== undefined) this.todos.update(row.key, { due } as Partial<StoredTodo>)
  }

  private todoRow(todo: string): Row<StoredTodo> | undefined {
    return (this.todos.rows.toArray as Row<StoredTodo>[]).find(row => (row.resource ?? row.key) === todo)
  }

  /** Makes `deck` the page's one deck, or unlinks its deck when `deck` is undefined. */
  linkDeck(page: Page, deck: string | undefined): void {
    const mentions = this.row(page)?.data.mentions ?? []
    const next = withDeck(mentions, this.state.decks, deck)
    if (next.join(' ') !== mentions.join(' ')) this.pages.update(page.key, { mentions: next })
  }

  /** What `HeldDeletes` does with a page, by its address, or by its key while it has none. */
  readonly holder: Holder = {
    hide: (name) => {
      this.hidden.add(name)
      this.rebuild()
    },
    show: (name) => {
      this.hidden.delete(name)
      this.rebuild()
    },
    remove: (name) => {
      const row = rowNamed(this.pages, name)
      if (row !== undefined) this.pages.remove(row.key)
    },
    nameNow: name => rowNamed(this.pages, name)?.resource ?? this.pages.currentKey(name),
  }

  /** Removes a suggestion once the person accepted or rejected it. */
  dismiss(suggestion: Suggestion): void {
    this.suggestions.remove(suggestion.id)
  }

  /** Adds the person's reply to a suggestion, for the agent to read. */
  reply(suggestion: Suggestion, reply: Reply): void {
    const stored = this.suggestions.rows.get(suggestion.id)?.data.reply ?? []
    this.suggestions.update(suggestion.id, {
      reply: [...stored, { text: reply.text, ...(reply.author === undefined ? {} : { author: reply.author }), ...(reply.created === undefined ? {} : { dateCreated: reply.created }) }],
    })
  }

  /** Waits until every change so far is stored, refused or in conflict. */
  async flush(): Promise<void> {
    await Promise.all([this.pages.flush(), this.suggestions.flush(), this.todos.flush()])
  }

  /** True while a change is not stored yet. */
  waiting(): boolean {
    return this.all().some(synced => synced.pending() > 0 || (synced.rows.toArray as Row<unknown>[]).some(row => synced.status(row.key) === 'saving'))
  }

  /** Removes the copies on this device and the changes still waiting, as when the person disconnects. */
  async forget(): Promise<void> {
    this.close()
    await Promise.all(this.all().map(synced => synced.disconnect()))
  }

  close(): void {
    this.stops.splice(0).forEach(stop => stop())
    this.all().forEach(synced => synced.close())
  }

  private all(): Synced<unknown>[] {
    return [...this.required(), ...this.linked()]
  }

  /** What Docs cannot show pages without. */
  private required(): Synced<unknown>[] {
    return [this.pages, this.suggestions, this.people] as Synced<unknown>[]
  }

  /**
   * The to-dos and decks a page links to. Without them the pages still open: an older grant may not cover them yet,
   * or the person kept Docs from them, and Hypersona then refuses the read. Their links show as not shared.
   */
  private linked(): Synced<unknown>[] {
    return [this.todos, this.decks] as Synced<unknown>[]
  }

  private pageOf(row: Row<Body>): Page {
    const front = frontOf(row)
    const details: Details = {
      ...(front.title === undefined ? {} : { title: front.title }),
      mentions: row.data.mentions ?? [],
      ...(front.image === undefined ? {} : { cover: front.image }),
      ...(front.icon === undefined ? {} : { icon: front.icon }),
    }
    const folder = row.elsewhere ? undefined : row.folder === undefined ? HOME_KEY : this.shown(row.folder)
    return {
      key: this.shown(row.key),
      ...(row.resource === undefined ? {} : { resource: row.resource }),
      ...(folder === undefined ? {} : { folder }),
      title: shownTitle(details, markdownOf(row.data.body)),
      details,
    }
  }

  private rebuild(): void {
    const byTitle = <T>(title: (item: T) => string) => (a: T, b: T) => title(a).localeCompare(title(b))
    // A page or folder made here before the app was opened again, and not stored yet, keeps its key all the same.
    for (const row of this.pages.rows.toArray as Row<Body>[]) if (row.resource === undefined) this.own.add(row.key)
    for (const folder of this.pages.folders.toArray as SyncedFolder[]) if (folder.container === undefined) this.own.add(folder.key)
    for (const key of this.own) {
      const now = this.pages.currentKey(key)
      if (now !== key) this.firstKeys.set(now, key)
    }
    this.state.folders = (this.pages.folders.toArray as SyncedFolder[])
      .map(folder => ({ container: this.shown(folder.key), title: folder.title || 'Untitled folder' }))
      .sort(byTitle(folder => folder.title))
    this.state.pages = (this.pages.rows.toArray as Row<Body>[]).map(row => this.pageOf(row))
      .filter(page => !this.hidden.has(page.key) && !this.hidden.has(page.resource ?? page.key))
      .sort(byTitle(page => page.title))
    for (const key of this.grewFrom.keys()) if (this.pages.status(key) === 'synced') this.grewFrom.delete(key)
    this.state.saves = Object.fromEntries(this.state.pages.map(page => [page.key, this.status(page)]))
    this.state.people = (this.people.rows.toArray as Row<StoredPerson>[])
      .map(row => ({ id: row.key, resource: row.resource ?? row.key, name: row.data.name }))
      .sort(byTitle(person => person.name))
    this.state.todos = (this.todos.rows.toArray as Row<StoredTodo>[])
      .filter(row => row.data.stepOf === undefined)
      .map(row => ({
        id: row.resource ?? row.key,
        name: row.data.name,
        done: row.data.actionStatus === 'CompletedActionStatus',
        ...(row.data.due === undefined ? {} : { due: row.data.due }),
        ...(row.folder === undefined ? {} : { list: row.folder }),
      }))
      .sort(byTitle(todo => todo.name))
    this.state.lists = (this.todos.folders.toArray as SyncedFolder[])
      .map(folder => ({ container: folder.key, title: folder.title }))
      .sort(byTitle(list => list.title))
    this.state.decks = (this.decks.rows.toArray as Row<FileData<{ title: string }>>[])
      .map(row => ({ id: row.resource ?? row.key, title: row.data.title ?? shownTitle({ mentions: [] }, row.data.body).replace(/^Untitled$/, 'Untitled deck') }))
      .sort(byTitle(deck => deck.title))
    this.state.suggestions = (this.suggestions.rows.toArray as Row<StoredSuggestion>[])
      .filter(row => this.showing !== undefined && row.data.about === this.showing)
      .map(suggestionOf)
      .filter(suggestion => suggestion.before !== undefined || suggestion.after !== undefined)
      .sort((a, b) => (a.created ?? '').localeCompare(b.created ?? ''))
  }
}

/**
 * The page's title, icon and cover: from the metadata first, where an assistant or another app sets them and which
 * Hypersona's own lists and search use, and from the file's front matter where the metadata has none (a page shared
 * with the person, whose metadata stays closed, or a file from another app). The next save writes them into the file.
 */
function frontOf(row: Row<Body> | undefined): PageFront {
  if (row === undefined) return {}
  const { fields } = parse(row.data.body ?? '')
  const pick = (key: keyof PageFront, stored: string | undefined) => {
    const value = stored !== undefined && stored !== '' ? stored : fields[key]
    return value === undefined || value === '' ? {} : { [key]: value }
  }
  return { ...pick('title', row.data.title), ...pick('icon', row.data.icon), ...pick('image', row.data.image) }
}

/** A stored suggestion as the screens show it. */
function suggestionOf(row: Row<StoredSuggestion>): Suggestion {
  const data = row.data
  const replies: Reply[] = (data.reply ?? [])
    .map(reply => ({ text: reply.text, ...(reply.author === undefined ? {} : { author: reply.author }), ...(reply.dateCreated === undefined ? {} : { created: reply.dateCreated }) }))
    .sort((a, b) => (a.created ?? '').localeCompare(b.created ?? ''))
  const suggestion: Suggestion = { resource: row.resource ?? row.key, etag: '', id: row.key, about: data.about, replies }
  const fields: [keyof Suggestion, string | undefined][] = [
    ['before', data.before], ['after', data.after], ['anchor', data.anchor], ['part', data.part],
    ['reason', data.description], ['author', data.author], ['created', data.dateCreated],
  ]
  for (const [key, value] of fields) {
    if (value !== undefined && value !== '') (suggestion as unknown as Record<string, string>)[key] = value
  }
  return suggestion
}

/**
 * Waits for a read Docs can do without. A refused read leaves it empty; only an ended connection (401) still counts,
 * so Docs asks the person to connect again.
 */
async function optional(read: Promise<void>): Promise<void> {
  try {
    await read
  }
  catch (error) {
    if (error instanceof LwsError && error.status === 401) throw error
    console.warn('Folio Docs could not read the to-dos or decks pages link to', error)
  }
}
