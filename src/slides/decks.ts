import { reactive } from 'vue'
import type { Client, FileData, FileKind } from '@hypersona-org/sdk'
import { LwsError, links } from '@hypersona-org/sdk'
import type { Row, Synced, SyncOptions, SyncStatus } from '@hypersona-org/sdk/sync'
import { openFileSync, openSync } from '@/suite/copies'
import type { Suggestion as StoredSuggestion } from '@/generated/suggestion'
import { suggestionShape } from '@/generated/suggestion'
import type { Holder } from '@/suite/held'
import { rowNamed } from '@/suite/held'
import { IMAGE, KIND_OF, KINDS, MediaStore } from '@/suite/media'
import { DECK_FOLDER } from './access'
import { parseDeck, starterDeck } from './deck'
import type { Suggestion } from './tracked'

/**
 * Where Slides keeps decks: each deck is one Markdown file of the kind Deck, with its title in the file's metadata, in
 * a container titled "Slides" at the storage root. A deck another app or an agent made elsewhere (an agent's create
 * over MCP picks a home folder of its own) is listed too, since the SDK reads the kind wherever the type search finds
 * it. Decks and the suggestions agents leave on them are kept on this device by the SDK's offline-first sync: a change
 * shows at once and is stored in the background, and a change made elsewhere shows without a reload.
 */

const TITLE = 'http://purl.org/dc/terms/title'

type Body = FileData<{ title: string }>

/** A Folio Slides deck as a file: Marp Markdown, with its title in its metadata. */
export const deckKind: FileKind<{ title: string }> = {
  iri: KINDS.deck,
  name: 'Deck',
  mediaType: 'text/markdown',
  details: {
    title: { iri: TITLE, kind: 'string', required: false, minLength: 1 },
  },
}

export interface DeckSummary {
  /** Stays the same from the moment the deck is added: its address once stored, a temporary key before. */
  key: string
  /** The stored file, once the server has it. Suggestions name the deck by it. */
  resource?: string
  title: string
}

/** Where a deck stands with the server. */
export type SaveState = 'saved' | 'saving' | 'waiting' | 'failed' | 'conflict'

interface State {
  decks: DeckSummary[]
  /** Counts every change to a deck, stored or made here, so a screen can read the open deck again. */
  changes: number
  /** Where each deck stands with the server, by its key. */
  saves: Record<string, SaveState>
  /** The suggestions on every deck, by the deck's stored address. */
  suggestions: Record<string, Suggestion[]>
  offline: boolean
}

/** Thrown when the server no longer accepts the app's token. */
export class LostAccess extends Error {}

export interface DecksOptions {
  /** Called when the server no longer accepts the app's token. Changes wait on this device until it connects again. */
  onLost?: () => void
  /** Replaces where the device copies and the outbox are kept, for tests. */
  sync?: Pick<SyncOptions<unknown>, 'store' | 'outbox' | 'leaderElection' | 'onlineDetector' | 'refreshEvery' | 'broadcast' | 'live'>
}

export class Decks {
  readonly state: State = reactive({ decks: [], changes: 0, saves: {}, suggestions: {}, offline: false })
  readonly media: MediaStore
  private readonly decks: Synced<Body>
  private readonly suggestions: Synced<StoredSuggestion>
  private readonly client: Client
  private readonly fetch: typeof globalThis.fetch
  private readonly stops: (() => void)[] = []
  private storage?: Promise<{ root: string }>

  constructor(client: Client, fetchImpl: typeof globalThis.fetch, options: DecksOptions = {}) {
    this.client = client
    this.fetch = fetchImpl
    this.media = new MediaStore(client, fetchImpl, KIND_OF, { image: [IMAGE] })
    const shared = { onAuthRequired: () => options.onLost?.(), ...options.sync }
    this.decks = openFileSync(client, deckKind, { container: DECK_FOLDER, ...shared } as SyncOptions<Body>)
    this.suggestions = openSync(client, suggestionShape, { anywhere: true, ...shared } as SyncOptions<StoredSuggestion>)
    for (const synced of [this.decks, this.suggestions] as Synced<unknown>[]) {
      const rows = synced.rows.subscribeChanges(() => this.rebuild())
      this.stops.push(() => rows.unsubscribe(), synced.onStatus(() => this.rebuild()))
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

  /** Waits until the decks and suggestions can be shown: from this device, or else from the server. */
  async open(): Promise<void> {
    try {
      await Promise.all([this.decks.ready, this.suggestions.ready])
    }
    catch (error) {
      throw error instanceof LwsError && error.status === 401 ? new LostAccess('The connection to Hypersona has ended') : error
    }
    this.rebuild()
  }

  /** Reads what changed on the server now. */
  async refresh(): Promise<void> {
    await Promise.all([this.decks.refresh(), this.suggestions.refresh()])
  }

  /**
   * A deck made on this device is keyed by its address once the server has stored it (SDK 0.4.0). The app keeps
   * naming it by the key it first had, so the open deck stays open: this maps the key a deck has now to that first
   * key. The SDK takes either key.
   */
  private readonly own = new Set<string>()
  /** The decks a held delete leaves out, by address or by key. */
  private readonly hidden = new Set<string>()
  private readonly firstKeys = new Map<string, string>()

  private shown(key: string): string {
    return this.firstKeys.get(key) ?? key
  }

  /** The key the app knows a deck by, for a key kept from before, such as one in the address bar. */
  keyOf(key: string): string {
    return this.shown(this.decks.currentKey(key))
  }

  /** The deck's Markdown as this device holds it. */
  markdown(key: string): string {
    return (this.decks.rows.get(this.decks.currentKey(key)) as Row<Body> | undefined)?.data.body ?? ''
  }

  find(key: string): DeckSummary | undefined {
    const known = this.keyOf(key)
    return this.state.decks.find(deck => deck.key === known)
  }

  status(key: string): SaveState {
    const status: SyncStatus = this.decks.status(key)
    if (status === 'saving' && this.state.offline) return 'waiting'
    return status === 'synced' ? 'saved' : status
  }

  /**
   * True while a change turned out to clash with one made elsewhere and the deck still shows this device's text: the SDK
   * takes that out next.
   */
  clashing(key: string): boolean {
    const mine = this.decks.conflict(key)?.mine.body
    return mine !== undefined && mine === this.markdown(key)
  }

  /** Keeps what is stored after a change made elsewhere at the same time, and drops this device's copy of it. */
  keepStored(key: string): void {
    this.decks.dismiss(key)
  }

  /** Changes the deck's Markdown on this device at once, and its title with it; the SDK stores both in the background. */
  save(key: string, markdown: string): void {
    const title = parseDeck(markdown).title.trim()
    this.decks.update(key, { body: markdown, title: title === '' ? undefined : title })
  }

  /**
   * Adds a deck to the Slides folder, with its title in the metadata: the Markdown given, such as a starter deck, or
   * else the blank starter.
   */
  create(title: string, markdown = starterDeck(title)): DeckSummary {
    const row = this.decks.insert({ body: markdown, title })
    this.own.add(row.key)
    this.rebuild()
    return summaryOf(row as Row<Body>)
  }

  /**
   * What `HeldDeletes` does with a deck, by its address, or by its key while it has none. Only the deck's Markdown file
   * goes: the pictures and files it links to are files of their own and stay.
   */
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
      const row = rowNamed(this.decks, name)
      if (row !== undefined) this.decks.remove(row.key)
    },
    nameNow: name => rowNamed(this.decks, name)?.resource ?? this.decks.currentKey(name),
  }

  /** The suggestions agents left on a deck, oldest first. */
  suggestionsOn(deck: DeckSummary | undefined): Suggestion[] {
    return deck?.resource === undefined ? [] : this.state.suggestions[deck.resource] ?? []
  }

  /** Removes a suggestion once the person accepted or rejected it. */
  dismiss(suggestion: Suggestion): void {
    this.suggestions.remove(suggestion.id)
  }

  /** The container a stored deck is in, where its media go too, from its `up` link: addresses are flat. */
  async containerOf(resource: string): Promise<string> {
    const response = await this.fetch(resource, { method: 'HEAD', credentials: 'omit', cache: 'no-cache' })
    const up = links(response.headers, 'up')[0]
    if (up !== undefined) return new URL(up, resource).toString()
    this.storage ??= this.client.lws.storage(this.client.base, this.client.persona)
    return (await this.storage).root
  }

  /** Waits until every change so far is stored, refused or in conflict. */
  async flush(): Promise<void> {
    await Promise.all([this.decks.flush(), this.suggestions.flush()])
  }

  /** Removes the copies on this device and the changes still waiting, as when the person disconnects. */
  async forget(): Promise<void> {
    this.close()
    await Promise.all([this.decks.disconnect(), this.suggestions.disconnect()])
  }

  close(): void {
    this.stops.splice(0).forEach(stop => stop())
    this.decks.close()
    this.suggestions.close()
  }

  private rebuild(): void {
    for (const key of this.own) {
      const now = this.decks.currentKey(key)
      if (now !== key) this.firstKeys.set(now, key)
    }
    this.state.decks = (this.decks.rows.toArray as Row<Body>[])
      .map(row => ({ ...summaryOf(row), key: this.shown(row.key) }))
      .filter(deck => !this.hidden.has(deck.key) && !this.hidden.has(deck.resource ?? deck.key))
      .sort((a, b) => a.title.localeCompare(b.title))
    this.state.saves = Object.fromEntries(this.state.decks.map(deck => [deck.key, this.status(deck.key)]))
    const byDeck: Record<string, Suggestion[]> = {}
    for (const row of this.suggestions.rows.toArray as Row<StoredSuggestion>[]) {
      const suggestion = suggestionOf(row)
      if (suggestion.before === undefined && suggestion.after === undefined) continue
      ;(byDeck[row.data.about] ??= []).push(suggestion)
    }
    for (const list of Object.values(byDeck)) list.sort((a, b) => (a.created ?? '').localeCompare(b.created ?? ''))
    this.state.suggestions = byDeck
    this.state.changes++
  }
}

function summaryOf(row: Row<Body>): DeckSummary {
  const title = row.data.title?.trim() || parseDeck(row.data.body).title.trim() || 'Untitled deck'
  return { key: row.key, ...(row.resource === undefined ? {} : { resource: row.resource }), title }
}

/** A stored suggestion as the deck shows it. */
function suggestionOf(row: Row<StoredSuggestion>): Suggestion {
  const data = row.data
  const suggestion: Suggestion = { id: row.key, about: data.about, ...(row.resource === undefined ? {} : { resource: row.resource }) }
  const fields: [keyof Suggestion, string | undefined][] = [
    ['before', data.before], ['after', data.after], ['anchor', data.anchor], ['part', data.part],
    ['reason', data.description], ['author', data.author], ['created', data.dateCreated],
  ]
  for (const [key, value] of fields) {
    if (value !== undefined && value !== '') (suggestion as unknown as Record<string, string>)[key] = value
  }
  return suggestion
}
