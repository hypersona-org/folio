import type { InjectionKey } from 'vue'
import { inject, onBeforeUnmount, provide, reactive } from 'vue'
import type { Client } from '@hypersona-org/sdk'
import type { Folder as SyncedFolder, Row, Synced, SyncOptions } from '@hypersona-org/sdk/sync'
import { openFileSync } from '@/suite/copies'
import type { ClashBases } from '@/docs/bases'
import { clashBases } from '@/docs/bases'
import { markdownOf } from '@/docs/frontmatter'
import { wordsOf } from '@/slides/deck'
import type { LinkedDeck, LinkedTodo, TaskList } from '@/docs/links'
import { dueTodos, linkedTodos } from '@/docs/links'
import { openPages, openTodos } from '@/docs/open'
import type { Body, DeckBody, Folder, Page } from '@/docs/pages'
import { HOME_KEY, deckKind, foldersOf, linkedDecks, pageOf } from '@/docs/pages'
import type { Todo } from '@/generated/todo'
import type { Things } from './find'
import { heldKey, heldNames } from './held'
import { partHref, useSuite } from './suite'

/**
 * What the sidebar and Find show of the other parts (round v326): the person's pages in their folders, how many to-dos
 * are due, and what Find looks through. Home and Docs read all of it themselves; the other parts read it here, from the
 * copy those parts keep on this device, and change nothing. What another part could not send yet goes out from here.
 */
export interface SideState {
  home: string
  folders: Folder[]
  pages: Page[]
  todos: LinkedTodo[]
  lists: TaskList[]
  decks: LinkedDeck[]
  /** Undefined until the to-dos were read, or when the part counts them itself. */
  due?: number
}

export interface SideOptions {
  /** Reads the to-dos too, for a part that does not have them. */
  todos?: boolean
  /** Reads the decks too, likewise. */
  decks?: boolean
  /** Replaces where the device copies are kept, for tests. */
  sync?: Partial<SyncOptions<unknown>>
}

export class SideList {
  readonly state: SideState = reactive({ home: HOME_KEY, folders: [], pages: [], todos: [], lists: [], decks: [] })
  private readonly client: Client
  private readonly options: SideOptions
  private pages?: Synced<Body>
  private todos?: Synced<Todo>
  private decks?: Synced<DeckBody>
  private readonly stops: (() => void)[] = []
  private readonly bases: ClashBases
  private closed = false

  constructor(client: Client, options: SideOptions = {}) {
    this.client = client
    this.options = options
    this.bases = clashBases(client.persona)
  }

  /** Starts reading. A part calls it once its own things show, so they never wait for the sidebar. */
  start(): void {
    if (this.closed || this.pages !== undefined) return
    const pages = openPages(this.client, this.bases, this.options.sync)
    this.pages = pages
    this.follow(pages, () => this.showPages())
    const folders = pages.folders.subscribeChanges(() => this.showPages())
    this.stops.push(() => folders.unsubscribe())
    // Undo in another tab brings a page back, and the day can change while the part is open.
    const again = () => {
      this.showPages()
      this.showTodos()
      this.showDecks()
    }
    document.addEventListener('visibilitychange', again)
    this.stops.push(() => document.removeEventListener('visibilitychange', again))
    if (this.options.todos === true) this.readTodos()
    if (this.options.decks !== true) return
    const decks = openFileSync(this.client, deckKind, { anywhere: true, ...this.options.sync } as SyncOptions<DeckBody>)
    this.decks = decks
    this.follow(decks, () => this.showDecks())
  }

  private readTodos(): void {
    const todos = openTodos(this.client, this.options.sync)
    this.todos = todos
    this.follow(todos, () => this.showTodos())
    const lists = todos.folders.subscribeChanges(() => this.showTodos())
    this.stops.push(() => lists.unsubscribe())
  }

  /** Shows what is there now and after each change. A read that fails leaves the sidebar with its links only. */
  private follow<T>(synced: Synced<T>, show: () => void): void {
    const rows = synced.rows.subscribeChanges(show)
    this.stops.push(() => rows.unsubscribe())
    synced.ready.then(() => { if (!this.closed) show() }, () => undefined)
  }

  private showPages(): void {
    const { pages } = this
    if (pages === undefined) return
    const gone = this.held('docs')
    this.state.folders = foldersOf(pages.folders.toArray as SyncedFolder[])
    this.state.pages = (pages.rows.toArray as Row<Body>[])
      .map(row => pageOf(row))
      .filter(page => !gone.has(page.key) && !gone.has(page.resource ?? page.key))
      .sort((a, b) => a.title.localeCompare(b.title))
  }

  private showTodos(): void {
    if (this.todos === undefined) return
    const gone = this.held('tasks')
    this.state.todos = linkedTodos(this.todos.rows.toArray as Row<Todo>[]).filter(todo => !gone.has(todo.id))
    this.state.lists = (this.todos.folders.toArray as SyncedFolder[]).map(folder => ({ container: folder.key, title: folder.title }))
    this.state.due = dueTodos(this.state.todos).length
  }

  private showDecks(): void {
    if (this.decks === undefined) return
    const gone = this.held('slides')
    this.state.decks = linkedDecks(this.decks.rows.toArray as Row<DeckBody>[]).filter(deck => !gone.has(deck.id))
  }

  /** What Find looks through. */
  get things(): Things {
    const { folders, pages, todos, lists, decks } = this.state
    return { folders, pages, todos, lists, decks, text: id => this.text(id) }
  }

  private text(id: string): string {
    const page = this.pages?.rows.get(id) as Row<Body> | undefined
    const deck = this.decks?.rows.get(id) as Row<DeckBody> | undefined
    return page === undefined ? wordsOf(deck?.data.body ?? '') : markdownOf(page.data.body ?? '')
  }

  /** What another part deleted a moment ago, while its Undo still counts. */
  private held(part: 'docs' | 'tasks' | 'slides'): Set<string> {
    return new Set(heldNames(heldKey(part, this.client.persona)))
  }

  /** Removes the copies on this device, as when the person disconnects. */
  async forget(): Promise<void> {
    this.close()
    this.bases.forget()
    await Promise.all([this.pages?.disconnect(), this.todos?.disconnect(), this.decks?.disconnect()])
  }

  close(): void {
    this.closed = true
    this.stops.splice(0).forEach(stop => stop())
    this.pages?.close()
    this.todos?.close()
    this.decks?.close()
  }
}

const SIDE: InjectionKey<SideList> = Symbol('side')

/**
 * Gives the Folio shell of this part the pages and the count. The part calls `start` when its own things show. Where
 * this copy of Folio does not run Docs, no page could be opened, and nothing is read. The part may use the pages too.
 */
export function useSideList(client: Client, options: SideOptions = {}): { start: () => void, state?: SideState, things?: Things } {
  const suite = useSuite()
  if (partHref(suite.config, 'docs', suite.persona) === undefined) return { start: () => undefined }
  const side = new SideList(client, options)
  provide(SIDE, side)
  suite.onDisconnect(() => side.forget())
  onBeforeUnmount(() => side.close())
  return side
}

export const useSide = (): SideList | undefined => inject(SIDE, undefined)
