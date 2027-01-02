import { reactive } from 'vue'
import type { Client, Member, OAuthSession, SharedThing, SharedWithMe } from '@hypersona-org/sdk'
import { LwsError, OAuthError, bearerFetch, createClient } from '@hypersona-org/sdk'
import type { Page } from '@/docs/pages'
import type { LinkedTodo } from '@/docs/links'
import { shownIcon, shownTitle } from '@/docs/details'
import { parse } from '@/docs/frontmatter'
import { parseDeck } from '@/slides/deck'
import type { Todo } from '@/generated/todo'
import { todoShape } from '@/generated/todo'
import type { Config, Persona } from '@/session'
import { accessPage, clientFor } from '@/session'

// What other people share with the person, for Folio's "Shared with you" (THU-1179, rounds v235 and v326): the list,
// and a shared page, deck or list opened to look at. The screens are another part of Folio; this is their data.
//
// Nothing of it is kept on the device: the list and what is opened live in memory only, every read goes to the other
// person's storage with a short visit token, and `forget()` drops it all (Disconnect, a switch of persona). So a stopped
// share closes on the next read, and nothing of someone else's is left behind in this browser.

export type SharedKind = 'page' | 'deck' | 'list'

/** One thing shared with the person that Folio can open. */
export interface SharedEntry {
  /** The thing's address on the other person's storage: stays the same, so a screen can key on it. */
  key: string
  /** The other person's storage, which the visit is for. */
  storage: string
  kind: SharedKind
  /** The sharer's name for it, when Hypersona may say it: someone else's words, so show them as text only. */
  title?: string
  /** Who shares, as `@handle`, when they show one. A name to show, not to tell people apart. */
  from?: string
}

/**
 * Where the list stands. `unread` of a list that is ready: what is shared whole and could not be looked into just now, so
 * Folio does not know yet what it is. `lost`: Folio's own access ended, so the person connects again. `hidden`: this Hypersona does not let people share, so there is nothing to show (no section).
 * `off`: the person has not let Folio see what is shared with them; `turnOn` is the page where they can.
 * `failed`: the list could not be read (offline); the last entries stay in `entries`.
 */
export type SharedState =
  | { state: 'loading' }
  | { state: 'hidden' }
  | { state: 'off', turnOn: string }
  | { state: 'lost' }
  | { state: 'ready', entries: SharedEntry[], unread?: string[] }
  | { state: 'failed', entries: SharedEntry[] }

/** A shared page, in the form Docs opens one (`Library.read`): its Markdown and its details from its front matter. */
export interface SharedPage {
  kind: 'page'
  entry: SharedEntry
  page: Page
  markdown: string
}

/** A shared deck, as Slides gets one from its store: its Marp Markdown and its title. */
export interface SharedDeck {
  kind: 'deck'
  entry: SharedEntry
  key: string
  resource: string
  title: string
  markdown: string
}

/** A shared list: its to-dos, as Docs shows linked to-dos. */
export interface SharedTodos {
  kind: 'list'
  entry: SharedEntry
  title: string
  todos: LinkedTodo[]
}

export type OpenedShared = SharedPage | SharedDeck | SharedTodos

/** The thing is no longer shared with the person, or Folio may no longer see what is: say so, and drop it. */
export class NoLongerShared extends Error {
  constructor() {
    super('This is no longer shared with you.')
    this.name = 'NoLongerShared'
  }
}

/** Folio's own access ended: it can read nothing until the person connects again. */
export class LostAccess extends Error {}

/** What `SharedWithYou` needs from Hypersona, so a test can stand in for it. */
export interface SharedSources {
  /** The person's shared-with-me list (`client.sharedWithMe()`). */
  read: () => Promise<SharedWithMe>
  /** Whether this Hypersona lets people share at all (`shared_with_me_supported` in its metadata). */
  supported: () => Promise<boolean>
  /**
   * The visit of the other person's storage: a client with a visit token and a fetch that carries the same token, for
   * pictures. `SharedWithYou` asks for one visit per storage and keeps it until `forget()`, so a page full of pictures
   * costs one token request, not one each (the token endpoint limits how often an app asks).
   */
  visitOf: (storage: string) => { client: Client, fetch: typeof fetch }
  /** The page where the person lets Folio see what people share with them. */
  turnOn: string
}

/** How often the list is read again while Folio is open, and on each return to the tab. */
const EVERY_MS = 60_000

/** `docs#Document` for any spelling of a shape IRI (`…/docs@1#Document`, `…/docs@1.1.0#Document`, `…/docs/1.0.0#Document`). */
function kindName(iri: string): string | undefined {
  const match = /\/([a-z0-9-]+)(?:@|\/)\d+(?:\.\d+){0,2}#(\w+)$/.exec(iri)
  return match === null ? undefined : `${match[1]}#${match[2]}`
}

/**
 * The kind Folio opens a shared thing as. A collection shared whole names no kinds (`'unknown'`): what is in it decides,
 * see `SharedWithYou`.
 */
function kindOf(thing: SharedThing): SharedKind | 'unknown' | undefined {
  if (thing.scope === 'kinds') return undefined
  const names = new Set((thing.kinds ?? []).map(kindName))
  if (thing.scope === 'item') {
    if (names.has('docs#Deck')) return 'deck'
    if (names.has('docs#Document')) return 'page'
    return undefined
  }
  if (thing.kinds === undefined) return 'unknown'
  return names.has('todo#Todo') ? 'list' : undefined
}

/**
 * The things Folio can open, in the order Hypersona lists them, each once. Kinds alone and other kinds are left out. A
 * collection shared whole takes the kind `whole` says for it, and is left out without one.
 */
export function entriesOf(shared: SharedWithMe, whole: (collection: string) => SharedKind | undefined = () => undefined): SharedEntry[] {
  const seen = new Set<string>()
  const entries: SharedEntry[] = []
  for (const from of shared.shared) {
    for (const thing of from.things) {
      const found = kindOf(thing)
      const kind = found === 'unknown' && thing.scope === 'collection' ? whole(thing.collection) : found === 'unknown' ? undefined : found
      if (kind === undefined || thing.scope === 'kinds') continue
      const key = thing.scope === 'item' ? thing.item : thing.collection
      if (seen.has(key)) continue
      seen.add(key)
      entries.push({
        key,
        storage: from.storage,
        kind,
        ...(thing.title === undefined || thing.title === '' ? {} : { title: thing.title }),
        ...(from.from === undefined ? {} : { from: `@${from.from.handle.replace(/^@/, '')}` }),
      })
    }
  }
  return entries
}

/** The name a screen shows for an entry: the sharer's title, else "Shared page", "Shared deck" or "Shared list". */
export function nameOf(entry: SharedEntry): string {
  return entry.title ?? { page: 'Shared page', deck: 'Shared deck', list: 'Shared list' }[entry.kind]
}

/** The to-do class: a member of a collection shared whole with one of these makes it a list. */
const ACTION = 'https://schema.org/Action'

/** Data in a listing that names no class of its own, so only reading it tells whether it is a to-do. */
function untyped(member: Member): boolean {
  const format = member.format?.split(';')[0]?.trim()
  return (format === 'application/ld+json' || format === 'text/turtle') && member.type.every(type => !type.includes(':') || type.startsWith('http://www.w3.org/ns/ldp#') || type.startsWith('https://www.w3.org/ns/lws#'))
}

/** What `whole` answers when the collection could not be read: it may still be a list. */
const UNREAD = 'unread'

const refused = (error: unknown, status: number) => error instanceof LwsError && error.problem.status === status

/** A visit, or a fresh token, is refused this way once Folio's own access has ended. */
const lost = (error: unknown) => error instanceof OAuthError && error.code === 'invalid_grant'

/** A refusal that means the share, or Folio's right to see it, has ended. */
function ended(error: unknown): boolean {
  if (error instanceof NoLongerShared) return true
  if (error instanceof LwsError) return error.problem.status === 401 || error.problem.status === 403 || error.problem.status === 404 || error.problem.status === 410
  if (error instanceof OAuthError) return error.code === 'access_denied' || error.code === 'invalid_target'
  return false
}

async function opening<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read()
  }
  catch (error) {
    throw ended(error) ? new NoLongerShared() : error
  }
}

/**
 * The things other people share with the person, live while Folio is open, and each opened to look at. Changing a
 * shared thing is not offered: Hypersona's page lets people share for looking only for now.
 */
export class SharedWithYou {
  readonly state: { list: SharedState } = reactive({ list: { state: 'loading' } as SharedState })
  private readonly sources: SharedSources
  /** Pictures by address: the object URL, or the read that makes it, so two asks at once read once. */
  private readonly pictures = new Map<string, Promise<string>>()
  /** One visit per storage, until `forget()`. */
  private readonly visits = new Map<string, { client: Client, fetch: typeof fetch }>()
  /** What a collection shared whole holds, by its address: read once, until `forget()`. */
  private readonly wholes = new Map<string, SharedKind | undefined>()
  private timer?: ReturnType<typeof setInterval>
  private reading?: Promise<void>
  /** Raised by `forget()`: whatever started before it ends without a trace. */
  private generation = 0
  private readonly onVisible = () => {
    if (document.visibilityState === 'visible') void this.refresh()
  }

  constructor(sources: SharedSources) {
    this.sources = sources
  }

  /** Reads the list now, again every minute, and each time the person comes back to the tab. */
  start(): void {
    if (this.timer !== undefined) return
    void this.refresh()
    this.timer = setInterval(() => void this.refresh(), EVERY_MS)
    document.addEventListener('visibilitychange', this.onVisible)
  }

  /** Reads the list again. Two calls at once read it once. */
  refresh(): Promise<void> {
    if (this.reading !== undefined) return this.reading
    const reading = this.read().finally(() => {
      if (this.reading === reading) this.reading = undefined
    })
    this.reading = reading
    return reading
  }

  private visit(storage: string): { client: Client, fetch: typeof fetch } {
    let visit = this.visits.get(storage)
    if (visit === undefined) {
      visit = this.sources.visitOf(storage)
      this.visits.set(storage, visit)
    }
    return visit
  }

  /**
   * What a collection shared whole holds: a list when a document in it is a to-do, or when it is empty (Folio shares
   * lists that way, and a new one has nothing in it yet); left out when it holds only other things, such as pages.
   * `unread` when it could not be read: that says nothing about the share.
   */
  private async whole(mine: number, storage: string, collection: string): Promise<SharedKind | typeof UNREAD | undefined> {
    if (this.wholes.has(collection)) return this.wholes.get(collection)
    if (mine !== this.generation) return undefined
    try {
      const { client } = this.visit(storage)
      const members = (await client.lws.list(collection)).flatMap(page => page.items)
      if (mine !== this.generation) return undefined
      // An empty folder is a new list, but only for now: what comes into it later decides, so it is not kept.
      if (members.length === 0) return 'list'
      if (members.some(member => member.type.some(type => type === ACTION || kindName(type) === 'todo#Todo'))) return this.keep(collection, 'list')
      // The listing names what each member is. Only data that names no class of its own may still be a to-do: read
      // the to-dos then, and never for pictures, pages or other files, which would be downloaded whole.
      if (!members.some(untyped)) return this.keep(collection, undefined)
      const todos = await (await client.shape(todoShape, { anywhere: true })).in(collection).list()
      if (mine !== this.generation) return undefined
      return this.keep(collection, todos.length > 0 ? 'list' : undefined)
    }
    catch (error) {
      if (lost(error)) throw error
      // A visit refused on the way says nothing about the share either.
      return ended(error) && !refused(error, 401) ? undefined : UNREAD
    }
  }

  private keep(collection: string, kind: SharedKind | undefined): SharedKind | undefined {
    this.wholes.set(collection, kind)
    return kind
  }

  private async read(): Promise<void> {
    const mine = this.generation
    let next: SharedState
    try {
      if (!await this.sources.supported()) {
        next = { state: 'hidden' }
      }
      else {
        const shared = await this.sources.read()
        // A forget() while the list was read wins: nothing more is asked of anyone's storage.
        if (mine !== this.generation) return
        const kinds = new Map<string, SharedKind | typeof UNREAD | undefined>()
        if (shared.permission) {
          await Promise.all(shared.shared.flatMap(from => from.things.flatMap(thing =>
            thing.scope === 'collection' && thing.kinds === undefined
              ? [this.whole(mine, from.storage, thing.collection).then(kind => void kinds.set(thing.collection, kind))]
              : [])))
        }
        if (shared.permission) {
          // What could not be read stays what it was, and is asked again on the next read.
          const before = new Map(this.entries.map(entry => [entry.key, entry.kind]))
          const entries = entriesOf(shared, (collection) => {
            const kind = kinds.get(collection)
            return kind === UNREAD ? before.get(collection) : kind
          })
          const unread = [...kinds].flatMap(([key, kind]) => kind === UNREAD && !before.has(key) ? [key] : [])
          next = { state: 'ready', entries, ...(unread.length === 0 ? {} : { unread }) }
        }
        else {
          next = { state: 'off', turnOn: this.sources.turnOn }
        }
      }
    }
    catch (error) {
      if (lost(error) || refused(error, 401)) next = { state: 'lost' }
      // Sharing is not on for this account: nothing to show.
      else if (refused(error, 404)) next = { state: 'hidden' }
      else next = { state: 'failed', entries: 'entries' in this.state.list ? this.state.list.entries : [] }
    }
    // A forget() while the list was read wins: nothing of before comes back.
    if (mine === this.generation) this.state.list = next
  }

  /** The entries the list holds now, also while a read failed. */
  get entries(): SharedEntry[] {
    return 'entries' in this.state.list ? this.state.list.entries : []
  }

  /**
   * Opens a shared thing to look at, read fresh from the other person's storage. Throws `NoLongerShared` when the share
   * stopped, the thing is gone, or Folio may no longer see what is shared; the list is read again first, as it knows
   * whether Folio's own access ended instead. That is `LostAccess`, and the list says so too.
   */
  async open(entry: SharedEntry): Promise<OpenedShared> {
    const mine = this.generation
    try {
      return await opening(() => this.read1(entry))
    }
    catch (error) {
      // After forget() nothing is read again: the list stays empty until the next start().
      if (mine !== this.generation) throw error
      if (lost(error)) this.state.list = { state: 'lost' }
      else if (error instanceof NoLongerShared) await this.refresh()
      if (this.state.list.state === 'lost') throw new LostAccess()
      throw error
    }
  }

  private async read1(entry: SharedEntry): Promise<OpenedShared> {
    const { client } = this.visit(entry.storage)
    if (entry.kind === 'list') {
      const todos = await (await client.shape(todoShape, { anywhere: true })).in(entry.key).list()
      return { kind: 'list', entry, title: nameOf(entry), todos: todos.filter(todo => todo.data.stepOf === undefined).map(linked).sort(byName) }
    }
    const fetched = await client.lws.read(entry.key, 'text/markdown')
    if (entry.kind === 'deck') {
      const title = parseDeck(fetched.text).title || nameOf(entry)
      return { kind: 'deck', entry, key: entry.key, resource: entry.key, title, markdown: fetched.text }
    }
    // A visitor cannot read metadata, so the title, icon and cover come from the page's front matter (THU-1181).
    const { fields, markdown } = parse(fetched.text)
    const details = {
      mentions: [],
      ...(fields.title === undefined ? {} : { title: fields.title }),
      ...shownIcon(fields.icon),
      ...(fields.image === undefined ? {} : { cover: fields.image }),
    }
    const title = fields.title ?? entry.title ?? shownTitle(details, markdown)
    return { kind: 'page', entry, page: { key: entry.key, resource: entry.key, title, details }, markdown }
  }

  /**
   * A picture in a shared thing, as an address an `<img>` can show (an object URL, dropped by `forget()`). Only a file
   * on the same storage is read, so a page cannot make Folio send the visit token, or ask, anywhere else.
   */
  picture(entry: SharedEntry, iri: string): Promise<string> {
    let address: string
    try {
      // The address as the browser will ask for it, `..` and `%2e%2e` resolved, before it is checked.
      address = new URL(iri).href
    }
    catch {
      return Promise.reject(new TypeError('Not a file of this storage'))
    }
    if (!address.startsWith(entry.storage.replace(/storage$/, 'r/'))) return Promise.reject(new TypeError('Not a file of this storage'))
    const kept = this.pictures.get(address)
    if (kept !== undefined) return kept
    const reading = this.readPicture(entry.storage, address)
    this.pictures.set(address, reading)
    // A read that failed is not kept, so the next ask tries again.
    reading.catch(() => {
      if (this.pictures.get(address) === reading) this.pictures.delete(address)
    })
    return reading
  }

  /** Past the browser's own cache too, which would keep the picture on this device after Disconnect. */
  private async readPicture(storage: string, address: string): Promise<string> {
    const mine = this.generation
    const response = await this.visit(storage).fetch(address, { credentials: 'omit', cache: 'no-store' })
    if (response.status === 401 || response.status === 403 || response.status === 404) throw new NoLongerShared()
    if (!response.ok) throw new Error(`Reading the picture answered ${response.status}`)
    const blob = await response.blob()
    // forget() came while it was read: make no URL that nothing would drop.
    if (mine !== this.generation) throw new NoLongerShared()
    return URL.createObjectURL(blob)
  }

  /** Drops the list, the pictures and the timer: on Disconnect and before a switch of persona. */
  forget(): void {
    this.generation++
    if (this.timer !== undefined) clearInterval(this.timer)
    this.timer = undefined
    // A read that still runs ends without a trace, and the next start() reads afresh instead of waiting on it.
    this.reading = undefined
    document.removeEventListener('visibilitychange', this.onVisible)
    for (const reading of this.pictures.values()) {
      reading.then(url => URL.revokeObjectURL(url), () => undefined)
    }
    this.pictures.clear()
    this.visits.clear()
    this.wholes.clear()
    this.state.list = { state: 'loading' }
  }
}

function linked(todo: { id: string, data: Todo }): LinkedTodo {
  return {
    id: todo.id,
    name: todo.data.name,
    done: todo.data.actionStatus === 'CompletedActionStatus',
    ...(todo.data.due === undefined ? {} : { due: todo.data.due }),
  }
}

function byName(a: LinkedTodo, b: LinkedTodo): number {
  return a.name.localeCompare(b.name)
}

/** The metadata of Hypersona's authorization server says whether people can share there. */
async function sharingSupported(issuer: string, fetchImpl: typeof fetch): Promise<boolean> {
  const response = await fetchImpl(`${issuer}/.well-known/oauth-authorization-server`, { credentials: 'omit' })
  // A busy server says nothing about sharing: the list reads as failed and keeps what it showed.
  if (!response.ok) throw new Error(`The metadata answered ${response.status}`)
  const metadata = await response.json() as { shared_with_me_supported?: unknown }
  return metadata.shared_with_me_supported === true
}

/** "Shared with you" for the connected persona, on the live Hypersona. Call `start()` when a screen shows it. */
export function sharedWithYou(config: Config, session: OAuthSession, who: Persona, fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)): SharedWithYou {
  const own = clientFor(config, session, who, fetchImpl)
  return new SharedWithYou({
    read: () => own.sharedWithMe(),
    supported: () => sharingSupported(config.issuer, fetchImpl),
    visitOf: (storage) => {
      // One visit: the client and the pictures share its token, and it trades again only shortly before it lapses.
      const visit = session.visit(storage)
      return { client: createClient({ storage, auth: visit, fetch: fetchImpl }), fetch: bearerFetch(visit, new URL(storage).origin, fetchImpl) }
    },
    turnOn: accessPage(config, window.location.origin, who),
  })
}
