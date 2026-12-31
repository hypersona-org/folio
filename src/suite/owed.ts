import type { Client, Remembered } from '@hypersona-org/sdk'
import type { SyncOverrides } from '@/memories/memory'
import type { Holder } from './held'
import { HeldDeletes, heldKey } from './held'
import type { FolioPartId } from './parts'

/** What opens the things of a part that is not on screen, as that part does itself. */
export interface Store {
  readonly holder: Holder
  readonly ready: Promise<unknown>
  flush: () => Promise<void>
  close: () => void
}

export interface OwedOptions {
  /** Reads with the app's token, for the pictures of a deck. */
  fetch: typeof fetch
  remember?: Remembered
  sync?: SyncOverrides
}

export type Holding = Exclude<FolioPartId, 'home' | 'memories'>
const PARTS: readonly Holding[] = ['tasks', 'docs', 'slides']

/** Each part is loaded only when something was left there. */
export async function storeOf(part: Holding, client: Client, options: OwedOptions): Promise<Store> {
  const sync = { ...options.sync, live: false, refreshEvery: 0 }
  if (part === 'tasks') {
    const { Notebook } = await import('@/notebook')
    const notebook = Notebook.open(client, options.remember, { sync })
    return { holder: notebook.holder, ready: notebook.opened, flush: () => notebook.flush(), close: () => notebook.close() }
  }
  if (part === 'docs') {
    const { Library } = await import('@/docs/library')
    const library = new Library(client, { sync })
    return { holder: library.holder, ready: library.open(), flush: () => library.flush(), close: () => library.close() }
  }
  const { Decks } = await import('@/slides/decks')
  const decks = new Decks(client, options.fetch, { sync })
  return { holder: decks.holder, ready: decks.open(), flush: () => decks.flush(), close: () => decks.close() }
}

/**
 * The deletes that the other parts of Folio left: the person deleted a page and went to their to-dos while the note
 * with Undo still showed. Each part opens as a page of its own, so the one they left cannot finish it, and the one they
 * are in does.
 */
export class Owed {
  private readonly timers = new Map<Holding, ReturnType<typeof setTimeout>>()
  private readonly open = new Set<() => void>()
  private closed = false
  private finishing?: Promise<unknown>

  private readonly client: Client
  private readonly persona: string
  private readonly others: readonly Holding[]
  private readonly options: OwedOptions

  constructor(client: Client, persona: string, part: FolioPartId, options: OwedOptions) {
    this.client = client
    this.persona = persona
    // Home shows the pages of Docs, and finishes a delete of one itself.
    const own = part === 'home' ? 'docs' : part
    this.others = PARTS.filter(other => other !== own)
    this.options = options
  }

  /** Finishes each delete once its time for Undo is over: another tab can still offer it. */
  start(): void {
    for (const part of this.others) this.later(part)
  }

  /** Finishes them all now, for a disconnect. Undefined when nothing is left. */
  finish(): Promise<unknown> | undefined {
    const left = this.others.filter(part => this.heldIn(part).owes)
    if (left.length === 0) return undefined
    this.finishing ??= Promise.all(left.map(part => this.settle(part, true))).finally(() => { this.finishing = undefined })
    return this.finishing
  }

  close(): void {
    this.closed = true
    this.timers.forEach(timer => clearTimeout(timer))
    this.timers.clear()
    this.open.forEach(close => close())
    this.open.clear()
  }

  private heldIn(part: Holding, holder?: Holder): HeldDeletes {
    const nothing = () => undefined
    return new HeldDeletes(heldKey(part, this.persona), holder ?? { hide: nothing, show: nothing, remove: nothing, nameNow: name => name })
  }

  private later(part: Holding): void {
    const due = this.heldIn(part).due
    if (due === undefined || this.closed) return
    clearTimeout(this.timers.get(part))
    this.timers.set(part, setTimeout(() => void this.settle(part, false).then(() => {
      // Another tab deleted more meanwhile. What could not be finished now waits for the next visit.
      if ((this.heldIn(part).due ?? 0) > Date.now()) this.later(part)
    }), Math.max(0, due - Date.now())))
  }

  private async settle(part: Holding, all: boolean): Promise<void> {
    try {
      const store = await storeOf(part, this.client, this.options)
      store.ready.catch(() => undefined)
      const held = this.heldIn(part, store.holder)
      const close = () => {
        held.close()
        store.close()
      }
      if (this.closed) return close()
      this.open.add(close)
      if (await held.finish(store.ready, all)) {
        await store.flush()
        // Without a network the delete waits on this device, which may need the note for longer than this page is open.
        if (globalThis.navigator?.onLine !== false) held.done()
      }
      this.open.delete(close)
      close()
    }
    catch (error) {
      // It stays noted: the next visit to Folio tries again.
      console.warn('Folio could not finish a delete of another part', error)
    }
  }
}
