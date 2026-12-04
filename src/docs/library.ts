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
import type { LinkedDeck, LinkedTodo, TaskList } from './links'
import { toggled, withDeck } from './links'
import type { Details } from './details'
import { shownTitle } from './details'
import type { Reply, Suggestion } from './suggestions'
import { COVER, DECK, DOCUMENT, EARLIER_TODOS, HOME, ICON, MENTIONS, TASKS_HOME, TITLE } from './vocab'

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
  /** True once the lists were read, or could not be: until then a to-do does not say which list it is in. */
  listsRead: boolean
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
 * `schema:image` (a picture's IRI) and the icon `doc:icon` (an emoji): docs 1.0.0 does not declare them, but its
 * metadata shape is open, so the server keeps them; docs 1.1.0 is to declare both (THU-794).
 */
export const documentKind: FileKind<PageFields> = {
  iri: DOCUMENT,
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
  readonly state: State = reactive({ home: HOME_KEY, folders: [], pages: [], people: [], suggestions: [], todos: [], lists: [], listsRead: false, decks: [], linksRead: false, saves: {}, offline: false, loaded: false })
  private readonly client: Client
  private readonly pages: Synced<Body>
  private readonly suggestions: Synced<StoredSuggestion>
  private readonly people: Synced<StoredPerson>
  private readonly todos: Synced<StoredTodo>
  private readonly decks: Synced<FileData<{ title: string }>>
  /** Which list each to-do is in, by the to-do's address. */
  private listOf = new Map<string, string>()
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

  constructor(client: Client, options: LibraryOptions = {}) {
    this.client = client
    const shared = { onAuthRequired: () => options.onLost?.(), ...options.sync }
    this.pages = openFileSync(client, documentKind, { container: HOME, folders: true, ...shared } as SyncOptions<Body>)
    this.suggestions = openSync(client, suggestionShape, { anywhere: true, ...shared } as SyncOptions<StoredSuggestion>)
    this.people = openSync(client, personShape, { anywhere: true, ...shared } as SyncOptions<StoredPerson>)
    // To-dos are read as Folio Tasks reads them: its To-dos folder, the lists in it, and to-dos anywhere else. A to-do
    // line the person types in a page is added to the Inbox, directly in the To-dos folder (round v56). Decks are only
    // read: Folio Slides keeps them.
    this.todos = openSync(client, todoShape, { container: TASKS_HOME, folders: true, alsoReads: EARLIER_TODOS, ...shared } as SyncOptions<StoredTodo>)
    this.decks = openFileSync(client, deckKind, { anywhere: true, ...shared } as SyncOptions<FileData<{ title: string }>>)
    for (const synced of this.all()) {
      const rows = synced.rows.subscribeChanges(() => this.rebuild())
      this.stops.push(() => rows.unsubscribe(), synced.onStatus(() => this.rebuild()))
    }
    const folders = this.pages.folders.subscribeChanges(() => this.rebuild())
    this.stops.push(() => folders.unsubscribe())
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
   * and decks pages link to fill in afterwards (`linksRead`).
   */
  async open(): Promise<void> {
    // The linked reads get their handlers first: when a required read fails, for example because the person left the
    // page while it loaded, their failures are not left unhandled (iPhone Safari reports those as page errors).
    const links = Promise.all(this.linked().map(synced => optional(synced.ready).catch(() => undefined)))
    try {
      await Promise.all(this.required().map(synced => synced.ready))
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
    void this.refreshLists().catch(() => undefined)
  }

  /** Reads what changed on the server now. */
  async refresh(): Promise<void> {
    await Promise.all([
      ...this.required().map(synced => synced.refresh()),
      ...this.linked().map(synced => optional(synced.refresh())),
      this.refreshLists().catch(() => undefined),
    ])
  }

  /**
   * Reads the lists of Folio Tasks: the titled folders inside its To-dos folder at the storage root, and which to-dos
   * each holds. Containers are locations, so a grant to read to-dos lets Docs read them; only to-dos it may read are
   * listed. Without the To-dos folder every linked to-do is in the Inbox, as Folio Tasks says too.
   */
  async refreshLists(): Promise<void> {
    try {
      await this.readLists()
    }
    finally {
      this.state.listsRead = true
    }
  }

  private async readLists(): Promise<void> {
    const { root } = await this.client.lws.storage(this.client.base, this.client.persona)
    const home = (await this.client.containers(root)).find(container => container.title === TASKS_HOME)
    const lists = home === undefined ? [] : (await this.client.containers(home.container)).filter(list => list.title !== undefined)
    const members = await Promise.all(lists.map(async list => ({ list, members: (await this.client.contents(list.container)).members })))
    this.listOf = new Map(members.flatMap(({ list, members }) => members.map(member => [member.id, list.container] as const)))
    this.state.lists = lists.map(list => ({ container: list.container, title: list.title! })).sort((a, b) => a.title.localeCompare(b.title))
    this.rebuild()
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

  read(page: Page): Opened {
    return { page, markdown: this.row(page)?.data.body ?? '' }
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

  /** Keeps what is stored after a change made elsewhere at the same time, and drops this device's copy of it. */
  keepStored(page: Page): void {
    this.pages.dismiss(page.key)
  }

  /** Changes the page's Markdown on this device at once; the SDK stores it in the background. */
  save(page: Page, markdown: string): void {
    this.pages.update(page.key, { body: markdown })
  }

  /**
   * Adds a page to a folder: an empty Markdown file of the Document kind, with its title in its metadata only. The
   * page shows its title above the text, so a heading in the body would show it twice.
   */
  create(folder: string, title: string): Page {
    const name = title.trim()
    const row = this.pages.insert({ body: '', title: name }, folder === HOME_KEY ? {} : { folder })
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
    this.pages.update(page.key, { title: title.trim() })
  }

  /** Sets the page's cover, a picture's IRI, or takes it off. Only the metadata is written. */
  setCover(page: Page, cover: string | undefined): void {
    this.pages.update(page.key, { image: cover })
  }

  /** Sets the page's icon, an emoji, or takes it off. Only the metadata is written. */
  setIcon(page: Page, icon: string | undefined): void {
    this.pages.update(page.key, { icon: icon?.trim() || undefined })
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

  remove(page: Page): void {
    this.pages.remove(page.key)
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
    const details: Details = {
      ...(row.data.title === undefined ? {} : { title: row.data.title }),
      mentions: row.data.mentions ?? [],
      ...(row.data.image === undefined ? {} : { cover: row.data.image }),
      ...(row.data.icon === undefined ? {} : { icon: row.data.icon }),
    }
    const folder = row.elsewhere ? undefined : row.folder === undefined ? HOME_KEY : this.shown(row.folder)
    return {
      key: this.shown(row.key),
      ...(row.resource === undefined ? {} : { resource: row.resource }),
      ...(folder === undefined ? {} : { folder }),
      title: shownTitle(details, row.data.body),
      details,
    }
  }

  private rebuild(): void {
    const byTitle = <T>(title: (item: T) => string) => (a: T, b: T) => title(a).localeCompare(title(b))
    for (const key of this.own) {
      const now = this.pages.currentKey(key)
      if (now !== key) this.firstKeys.set(now, key)
    }
    this.state.folders = (this.pages.folders.toArray as SyncedFolder[])
      .map(folder => ({ container: this.shown(folder.key), title: folder.title || 'Untitled folder' }))
      .sort(byTitle(folder => folder.title))
    this.state.pages = (this.pages.rows.toArray as Row<Body>[]).map(row => this.pageOf(row)).sort(byTitle(page => page.title))
    this.state.saves = Object.fromEntries(this.state.pages.map(page => [page.key, this.status(page)]))
    this.state.people = (this.people.rows.toArray as Row<StoredPerson>[])
      .map(row => ({ id: row.key, resource: row.resource ?? row.key, name: row.data.name }))
      .sort(byTitle(person => person.name))
    this.state.todos = (this.todos.rows.toArray as Row<StoredTodo>[])
      .filter(row => row.data.stepOf === undefined)
      .map(row => {
        const id = row.resource ?? row.key
        const list = this.listOf.get(id)
        return {
          id,
          name: row.data.name,
          done: row.data.actionStatus === 'CompletedActionStatus',
          ...(row.data.due === undefined ? {} : { due: row.data.due }),
          ...(list === undefined ? {} : { list }),
        }
      })
      .sort(byTitle(todo => todo.name))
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
