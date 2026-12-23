import { reactive } from 'vue'
import type { Remembered } from '@hypersona-org/sdk'
import { authorsOf } from '@hypersona-org/sdk'
import type { Item } from '@/notebook'
import { isDone } from '@/notebook'

/** Where Folio keeps on the device who wrote the to-dos, of one persona at a time. */
export const WRITERS_KEY = 'folio.writers'

/** What Folio knows about who wrote one to-do. */
interface Known {
  /** The client id of the app or assistant that added it. Empty: the person did, with no app. Null: Hypersona names nobody. */
  added: string | null
  /** Who finished it, for the time it was finished at (empty when the to-do says none). Null: not known for sure. */
  done?: { at: string, by: string | null }
}

export interface WritersOptions {
  /** Hypersona's address. */
  issuer: string
  persona: string
  /** Folio's own client id: a to-do the person added in Folio gets no words. */
  own: string
  /** Asks Hypersona with the app's token. */
  authorized: typeof fetch
  /** Reads the public catalog, without a token. */
  open: typeof fetch
  /** Where what is known is kept on this device. */
  remember?: Remembered
}

/** Requests under way at once. */
const AT_ONCE = 4
/** To-dos kept on the device, the last looked up first to stay. */
const KEPT = 1000
/** How long Folio waits after Hypersona could not answer. */
const PAUSE = 60_000
/** How far the time a to-do says it was finished may be from the time it was stored, in milliseconds. */
const CLOSE = 2 * 60_000

/**
 * Who added and who finished the to-dos on screen: "Added by Claude" (frame 372:125). Hypersona names the writer of
 * each to-do by its client id, one `HEAD` per to-do, and its public catalog names the apps and assistants it reviewed.
 * An app that is not in the catalog is never named, since its name is only what it says about itself. Who added a to-do
 * never changes, so that is asked once per device.
 */
export class Writers {
  private readonly state = reactive({
    known: {} as Record<string, Known>,
    names: {} as Record<string, string>,
    /** The catalog was read on this page, so an app without a name has none. */
    named: false,
  })

  private readonly options: WritersOptions
  /** Whose to-dos these are: what the device kept for another persona is not used. */
  private readonly of: string
  private readonly queue = new Map<string, Item>()
  /** To-dos Hypersona refused to answer about: not asked again on this page. */
  private readonly refused = new Set<string>()
  /** The question under way for each to-do, as `questionOf` words it. */
  private readonly asking = new Map<string, string>()
  private busy = 0
  private pausedUntil = 0
  private naming = false
  private stopped = false

  constructor(options: WritersOptions) {
    this.options = options
    this.of = `${options.issuer} ${options.persona}`
    this.restore()
  }

  /** The words on a to-do's card or row. Undefined when the person added it, or while Folio does not know. */
  words(item: Item): string | undefined {
    const known = item.entity.resource === undefined ? undefined : this.state.known[item.entity.resource]
    if (known === undefined) return undefined
    const finisher = isDone(item) && known.done?.at === finishedAt(item) ? this.nameOf(known.done.by) : undefined
    if (finisher !== undefined) return `Done by ${finisher}`
    const adder = this.nameOf(known.added)
    if (adder !== undefined) return `Added by ${adder}`
    // A to-do that arrives while the person looks says that much, also when its app has no name.
    const unnamed = known.added === null || (this.isOther(known.added) && this.state.named)
    return item.fresh && unnamed ? 'Added by another app' : undefined
  }

  /** Looks up the to-dos on screen that Folio does not know the writer of yet. */
  want(items: readonly Item[]): void {
    if (this.stopped || Date.now() < this.pausedUntil) return
    this.queue.clear()
    for (const item of items) {
      const resource = item.entity.resource
      // Until a change is stored, Hypersona still names who wrote the to-do before it.
      if (resource === undefined || item.pending || this.refused.has(resource) || this.asking.get(resource) === questionOf(item)) continue
      const known = this.state.known[resource]
      // Open again: who finishes it next is a new question.
      if (known?.done !== undefined && !isDone(item)) delete known.done
      if (known === undefined || (isDone(item) && known.done?.at !== finishedAt(item))) this.queue.set(resource, item)
    }
    this.pump()
    this.nameThem()
  }

  /** Forgets everything on this device, as when the person disconnects. */
  forget(): void {
    this.close()
    this.options.remember?.removeItem(WRITERS_KEY)
  }

  close(): void {
    this.stopped = true
    this.queue.clear()
  }

  private isOther(client: string | null): client is string {
    return client !== null && client !== '' && client !== this.options.own
  }

  private nameOf(client: string | null): string | undefined {
    return this.isOther(client) ? this.state.names[client] : undefined
  }

  private pump(): void {
    while (this.busy < AT_ONCE && !this.stopped) {
      const next = this.queue.entries().next().value
      if (next === undefined) return
      const [resource, item] = next
      this.queue.delete(resource)
      this.busy += 1
      void this.lookUp(resource, item).finally(() => {
        this.busy -= 1
        this.pump()
        this.nameThem()
        if (this.busy === 0) this.save()
      })
    }
  }

  private async lookUp(resource: string, item: Item): Promise<void> {
    const question = questionOf(item)
    this.asking.set(resource, question)
    try {
      const response = await this.options.authorized(resource, { method: 'HEAD', cache: 'no-store' })
      // The to-do was finished or opened again meanwhile, and that question has its own answer.
      if (this.stopped || this.asking.get(resource) !== question) return
      if (response.ok) {
        const { created, modified } = authorsOf(response.headers)
        const added = this.state.known[resource]?.added ?? (created === undefined ? null : created.app ?? '')
        const at = finishedAt(item)
        this.state.known[resource] = {
          added,
          ...(isDone(item) ? { done: { at, by: storedAsFinished(at, response.headers.get('Last-Modified')) ? modified?.app ?? null : null } } : {}),
        }
      }
      else if (response.status === 403 || response.status === 404) {
        this.refused.add(resource)
      }
      else {
        this.pause()
      }
    }
    catch {
      // No network, or the connection ended: the board says so itself.
      this.pause()
    }
    finally {
      if (this.asking.get(resource) === question) this.asking.delete(resource)
    }
  }

  private pause(): void {
    this.queue.clear()
    this.pausedUntil = Date.now() + PAUSE
  }

  /** Reads the catalog once, when an app or assistant on screen has no name yet. */
  private nameThem(): void {
    if (this.stopped || this.naming || this.state.named || Date.now() < this.pausedUntil) return
    const met = Object.values(this.state.known).flatMap(each => [each.added, each.done?.by ?? null])
    if (!met.some(client => this.isOther(client) && this.state.names[client] === undefined)) return
    this.naming = true
    void this.readNames().catch(() => this.pause()).finally(() => this.naming = false)
  }

  private async readNames(): Promise<void> {
    const response = await this.options.open(`${this.options.issuer}/api/catalog`, { credentials: 'omit' })
    if (!response.ok) throw new Error(`The catalog answered ${response.status}`)
    const names = namesOf(await response.json(), this.options.issuer)
    if (this.stopped) return
    this.state.names = names
    this.state.named = true
    this.save()
  }

  private restore(): void {
    try {
      const kept = JSON.parse(this.options.remember?.getItem(WRITERS_KEY) ?? '{}') as { of?: string, known?: Record<string, Known>, names?: Record<string, string> }
      if (kept.of !== this.of) return
      this.state.known = kept.known ?? {}
      this.state.names = kept.names ?? {}
    }
    catch {
      // Not readable: everything is looked up again.
    }
  }

  private save(): void {
    if (this.stopped) return
    const known = Object.entries(this.state.known).slice(-KEPT)
    if (known.length === 0) return
    try {
      this.options.remember?.setItem(WRITERS_KEY, JSON.stringify({ of: this.of, known: Object.fromEntries(known), names: this.state.names }))
    }
    catch {
      // Storage is full or closed: then it lasts this page only.
    }
  }
}

/** What is asked about a to-do: who added it, and once it is done who finished it then. */
function questionOf(item: Item): string {
  return isDone(item) ? `done ${finishedAt(item)}` : 'open'
}

function finishedAt(item: Item): string {
  return item.entity.data.endTime ?? ''
}

/**
 * True when the last change is the one that finished the to-do, so who made that change finished it. The to-do says when
 * it was finished, and that must be when it was last stored. Without that time nobody is named: the last to change it
 * may have changed something else.
 */
function storedAsFinished(at: string, lastModified: string | null): boolean {
  return Math.abs(Date.parse(at) - Date.parse(lastModified ?? '')) <= CLOSE
}

/** The apps and assistants of Hypersona's catalog by client id, which a card names in the address of its logo. */
function namesOf(catalog: unknown, issuer: string): Record<string, string> {
  const { apps } = catalog as { apps?: { name?: unknown, logo?: unknown }[] }
  const names: Record<string, string> = {}
  for (const { name, logo } of apps ?? []) {
    if (typeof name !== 'string' || typeof logo !== 'string' || !URL.canParse(logo, issuer)) continue
    const client = new URL(logo, issuer).searchParams.get('client_id')
    if (client !== null) names[client] = name
  }
  return names
}
