import { reactive } from 'vue'
import type { Client, OAuthSession, SharedThing, SharedWithMe } from '@hypersona-org/sdk'
import { LwsError, OAuthError, bearerFetch, createClient } from '@hypersona-org/sdk'
import type { Page } from '@/docs/library'
import type { LinkedTodo } from '@/docs/links'
import { shownTitle } from '@/docs/details'
import { parse } from '@/docs/frontmatter'
import { parseDeck } from '@/slides/deck'
import type { Todo } from '@/generated/todo'
import { todoShape } from '@/generated/todo'
import type { Config, Persona } from '@/session'
import { clientFor } from '@/session'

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
 * Where the list stands. `hidden`: this Hypersona does not let people share, so there is nothing to show (no section).
 * `off`: the person has not let Folio see what is shared with them; `turnOn` is the page where they can.
 * `failed`: the list could not be read (offline); the last entries stay in `entries`.
 */
export type SharedState =
  | { state: 'loading' }
  | { state: 'hidden' }
  | { state: 'off', turnOn: string }
  | { state: 'ready', entries: SharedEntry[] }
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

/** What `SharedWithYou` needs from Hypersona, so a test can stand in for it. */
export interface SharedSources {
  /** The person's shared-with-me list (`client.sharedWithMe()`). */
  read: () => Promise<SharedWithMe>
  /** Whether this Hypersona lets people share at all (`shared_with_me_supported` in its metadata). */
  supported: () => Promise<boolean>
  /** A client for the other person's storage, with a visit token. */
  clientOf: (storage: string) => Client
  /** A fetch that carries the visit token for that storage, for pictures. */
  fetchOf: (storage: string) => typeof fetch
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

function kindOf(thing: SharedThing): SharedKind | undefined {
  if (thing.scope === 'kinds') return undefined
  const names = new Set((thing.kinds ?? []).map(kindName))
  if (thing.scope === 'item') {
    if (names.has('docs#Deck')) return 'deck'
    if (names.has('docs#Document')) return 'page'
    return undefined
  }
  // A collection shared whole names no kinds: Folio shares lists that way, so it opens as one.
  return thing.kinds === undefined || names.has('todo#Todo') ? 'list' : undefined
}

/** The things Folio can open, in the order Hypersona lists them, each once. Kinds alone and other kinds are left out. */
export function entriesOf(shared: SharedWithMe): SharedEntry[] {
  const seen = new Set<string>()
  const entries: SharedEntry[] = []
  for (const from of shared.shared) {
    for (const thing of from.things) {
      const kind = kindOf(thing)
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

/** A refusal that means the share, or Folio's right to see it, has ended. */
function ended(error: unknown): boolean {
  if (error instanceof NoLongerShared) return true
  if (error instanceof LwsError) return error.problem.status === 401 || error.problem.status === 403 || error.problem.status === 404 || error.problem.status === 410
  if (error instanceof OAuthError) return error.code === 'access_denied' || error.code === 'invalid_target' || error.code === 'invalid_grant'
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
  private readonly pictures = new Map<string, string>()
  private timer?: ReturnType<typeof setInterval>
  private reading?: Promise<void>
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
    this.reading ??= this.read().finally(() => {
      this.reading = undefined
    })
    return this.reading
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
        next = shared.permission ? { state: 'ready', entries: entriesOf(shared) } : { state: 'off', turnOn: this.sources.turnOn }
      }
    }
    catch (error) {
      // Folio's own grant ended, or sharing is not on for this account: nothing to show.
      if (error instanceof LwsError && (error.problem.status === 401 || error.problem.status === 404)) next = { state: 'hidden' }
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
   * stopped, the thing is gone, or Folio may no longer see what is shared; the list is then read again.
   */
  async open(entry: SharedEntry): Promise<OpenedShared> {
    try {
      return await opening(() => this.read1(entry))
    }
    catch (error) {
      if (error instanceof NoLongerShared) void this.refresh()
      throw error
    }
  }

  private async read1(entry: SharedEntry): Promise<OpenedShared> {
    const client = this.sources.clientOf(entry.storage)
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
      ...(fields.icon === undefined ? {} : { icon: fields.icon }),
      ...(fields.image === undefined ? {} : { cover: fields.image }),
    }
    const title = fields.title ?? entry.title ?? shownTitle(details, markdown)
    return { kind: 'page', entry, page: { key: entry.key, resource: entry.key, title, details }, markdown }
  }

  /**
   * A picture in a shared thing, as an address an `<img>` can show (an object URL, dropped by `forget()`). Only a file
   * on the same storage is read, so a page cannot make Folio send the visit token, or ask, anywhere else.
   */
  async picture(entry: SharedEntry, iri: string): Promise<string> {
    const kept = this.pictures.get(iri)
    if (kept !== undefined) return kept
    if (!iri.startsWith(entry.storage.replace(/storage$/, 'r/'))) throw new TypeError('Not a file of this storage')
    const response = await this.sources.fetchOf(entry.storage)(iri, { credentials: 'omit' })
    if (response.status === 401 || response.status === 403 || response.status === 404) throw new NoLongerShared()
    if (!response.ok) throw new Error(`Reading the picture answered ${response.status}`)
    const url = URL.createObjectURL(await response.blob())
    this.pictures.set(iri, url)
    return url
  }

  /** Drops the list, the pictures and the timer: on Disconnect and before a switch of persona. */
  forget(): void {
    this.generation++
    if (this.timer !== undefined) clearInterval(this.timer)
    this.timer = undefined
    document.removeEventListener('visibilitychange', this.onVisible)
    for (const url of this.pictures.values()) URL.revokeObjectURL(url)
    this.pictures.clear()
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
  if (!response.ok) return false
  const metadata = await response.json() as { shared_with_me_supported?: unknown }
  return metadata.shared_with_me_supported === true
}

/** "Shared with you" for the connected persona, on the live Hypersona. Call `start()` when a screen shows it. */
export function sharedWithYou(config: Config, session: OAuthSession, who: Persona, fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)): SharedWithYou {
  const own = clientFor(config, session, who, fetchImpl)
  return new SharedWithYou({
    read: () => own.sharedWithMe(),
    supported: () => sharingSupported(config.issuer, fetchImpl),
    clientOf: storage => createClient({ storage, auth: session.visit(storage), fetch: fetchImpl }),
    fetchOf: storage => bearerFetch(session.visit(storage), new URL(storage).origin, fetchImpl),
    turnOn: `${config.issuer}/admin/apps`,
  })
}
