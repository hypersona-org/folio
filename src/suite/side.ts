import type { InjectionKey } from 'vue'
import { inject, onBeforeUnmount, provide, reactive } from 'vue'
import type { Client } from '@hypersona-org/sdk'
import type { Folder as SyncedFolder, Row, Synced, SyncOptions } from '@hypersona-org/sdk/sync'
import type { ClashBases } from '@/docs/bases'
import { clashBases } from '@/docs/bases'
import type { LinkedTodo } from '@/docs/links'
import { dueTodos, linkedTodos } from '@/docs/links'
import { openPages, openTodos } from '@/docs/open'
import type { Body, Folder, Page } from '@/docs/pages'
import { HOME_KEY, foldersOf, pageOf } from '@/docs/pages'
import type { Todo } from '@/generated/todo'
import { heldKey, heldNames } from './held'
import { partHref, useSuite } from './suite'

/**
 * What the sidebar shows of the other parts (round v326): the person's pages in their folders, and how many to-dos are
 * due. Home and Docs read both themselves; the other parts read them here, from the copy those parts keep on this
 * device, and change nothing. What another part could not send yet goes out from here.
 */
export interface SideState {
  home: string
  folders: Folder[]
  pages: Page[]
  /** Undefined until the to-dos were read, or when the part counts them itself. */
  due?: number
}

export interface SideOptions {
  /** Reads the to-dos too, for a part that does not have them. */
  todos?: boolean
  /** Replaces where the device copies are kept, for tests. */
  sync?: Partial<SyncOptions<unknown>>
}

export class SideList {
  readonly state: SideState = reactive({ home: HOME_KEY, folders: [], pages: [] })
  private readonly client: Client
  private readonly options: SideOptions
  private pages?: Synced<Body>
  private todos?: Synced<Todo>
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
      this.count()
    }
    document.addEventListener('visibilitychange', again)
    this.stops.push(() => document.removeEventListener('visibilitychange', again))
    if (this.options.todos !== true) return
    const todos = openTodos(this.client, this.options.sync)
    this.todos = todos
    this.follow(todos, () => this.count())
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

  private count(): void {
    if (this.todos === undefined) return
    const gone = this.held('tasks')
    const due: LinkedTodo[] = dueTodos(linkedTodos(this.todos.rows.toArray as Row<Todo>[]))
    this.state.due = due.filter(todo => !gone.has(todo.id)).length
  }

  /** What another part deleted a moment ago, while its Undo still counts. */
  private held(part: 'docs' | 'tasks'): Set<string> {
    return new Set(heldNames(heldKey(part, this.client.persona)))
  }

  /** Removes the copies on this device, as when the person disconnects. */
  async forget(): Promise<void> {
    this.close()
    this.bases.forget()
    await Promise.all([this.pages?.disconnect(), this.todos?.disconnect()])
  }

  close(): void {
    this.closed = true
    this.stops.splice(0).forEach(stop => stop())
    this.pages?.close()
    this.todos?.close()
  }
}

const SIDE: InjectionKey<SideState> = Symbol('side')

/**
 * Gives the Folio shell of this part the pages and the count. The part calls `start` when its own things show. Where
 * this copy of Folio does not run Docs, no page could be opened, and nothing is read.
 */
export function useSideList(client: Client, options: SideOptions = {}): { start: () => void } {
  const suite = useSuite()
  if (partHref(suite.config, 'docs', suite.persona) === undefined) return { start: () => undefined }
  const side = new SideList(client, options)
  provide(SIDE, side.state)
  suite.onDisconnect(() => side.forget())
  onBeforeUnmount(() => side.close())
  return side
}

export const useSide = (): SideState | undefined => inject(SIDE, undefined)
