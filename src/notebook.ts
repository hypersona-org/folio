import { reactive } from 'vue'
import type { Client, Remembered } from '@hypersona-org/sdk'
import { LwsError } from '@hypersona-org/sdk'
import type { FailedWrite, KeptConflict, Row, Synced, SyncOptions } from '@hypersona-org/sdk/sync'
import { openSync } from '@hypersona-org/sdk/sync'
import type { Status } from './generated/status'
import { statusShape } from './generated/status'
import type { Todo } from './generated/todo'
import { todoShape } from './generated/todo'
import type { Holder } from './suite/held'
import { rowNamed } from './suite/held'
import { daysFromToday, dueToday } from './dates'
import type { BoardStatus, Group } from './tasks/statuses'
import { DEFAULTS, defaults, heirOf, hexOf, lastOfGroup, ordered, patchFor, statusOf } from './tasks/statuses'
import { withoutTrailing } from './text'

/** The container the app keeps its lists in. A to-do directly in it, or anywhere else, is in the Inbox. */
export const HOME = 'To-dos'

/** The container the app keeps the statuses of its lists in, beside the lists, so it never shows as a list itself. */
export const STATUSES = 'To-do statuses'

// A to-do written by another app may declare an earlier version of the shape. The app reads those too.
const EARLIER = [
  'https://hypersona.org/shapehub/todo/1.3.0#Todo',
  'https://hypersona.org/shapehub/todo/1.2.0#Todo',
  'https://hypersona.org/shapehub/todo/1.1.0#Todo',
  'https://hypersona.org/shapehub/todo/1.0.0#Todo',
]
/** Statuses came with todo 1.3.0; the app wrote them in that version until it moved to 1.4.0 for tags. */
const EARLIER_STATUSES = ['https://hypersona.org/shapehub/todo/1.3.0#Status']

/** Where a row stands with the server, as the row shows it. Nothing shown when it is stored. */
export type Mark = 'not-saved' | 'failed' | 'conflict'

export interface Item {
  /** Stays the same from the moment the to-do is added, before and after the server has it. */
  key: string
  entity: {
    /** The address of the stored document, once the server has it. */
    resource?: string
    data: Todo
  }
  /** The list the to-do is in, by its key. */
  container?: string
  /** True for a to-do that arrived while the app was open and that this app did not add. */
  fresh: boolean
  /** What is on screen is not what Hypersona has: a change is on its way, waits, or was refused. */
  pending?: true
  mark?: Mark
  failure?: FailedWrite<Todo>
  conflict?: KeptConflict<Todo>
}

export interface List {
  /** The list's key: its address once stored, a temporary key before. */
  container: string
  title: string
  /** The list's address, once the server has made it. A status names its list by this address. */
  address?: string
}

/**
 * Whether the app can keep statuses. `unavailable`: Hypersona refused the Status kind, as for a connection made before
 * Folio Tasks asked for it; the board then shows the four default statuses.
 */
export type StatusesState = 'loading' | 'ready' | 'unavailable'

/** A stored status, with the list it belongs to. */
export interface ListStatus extends BoardStatus {
  list: string
}

export type SmartList = 'inbox' | 'starred' | 'today' | 'week'
export type Selection = { smart: SmartList } | { list: string }

interface State {
  lists: List[]
  items: Item[]
  /** The stored statuses of every list. A list with none shows the four defaults. */
  statuses: ListStatus[]
  statusesState: StatusesState
  /** True once something can be shown: the copy on this device, or the first read. */
  loaded: boolean
  /** True while the app checks the server after showing the copy on this device. */
  checking: boolean
  /** True while the browser says it has no network. */
  offline: boolean
}

/** Thrown when the server no longer accepts the app's token. */
export class LostAccess extends Error {}

export interface OpenOptions {
  /** Called when the server no longer accepts the app's token. Writes wait until the person connects again. */
  onLost?: () => void
  /** Replaces where the device copy and the outbox are kept, for tests. */
  sync?: Pick<SyncOptions<Todo | Status>, 'store' | 'outbox' | 'leaderElection' | 'onlineDetector' | 'refreshEvery' | 'broadcast' | 'live'>
}

/**
 * The person's to-dos and lists. The screen reads the copy kept on this device and changes it at once; the SDK stores
 * each change in the background, retries while offline, and merges with changes made elsewhere.
 */
export class Notebook {
  readonly state: State = reactive({ lists: [], items: [], statuses: [], statusesState: 'loading', loaded: false, checking: false, offline: false })
  private loading: Promise<void> = Promise.resolve()
  private readonly synced: Synced<Todo>
  private statusSynced?: Synced<Status>
  /** The statuses this app added, to notice when Hypersona refuses them. */
  private readonly ownStatuses = new Set<string>()
  private readonly client: Client
  /** Keys this app added, so a to-do it added never counts as arriving from another app. */
  private readonly own = new Set<string>()
  private readonly ownLists = new Set<string>()
  /**
   * A to-do, list or status made on this device is keyed by its address once the server has stored it (SDK 0.4.0).
   * The page keeps naming it by the key it first had, so what is open, picked or being typed in stays so: this maps
   * the key a row has now to that first key. The SDK takes either key.
   */
  private readonly firstKeys = new Map<string, string>()
  private readonly freshKeys = new Set<string>()
  private baseline?: Set<string>
  private readonly stops: (() => void)[] = []

  private constructor(client: Client, remember: Remembered | undefined, options: OpenOptions) {
    this.client = client
    this.synced = openSync(client, todoShape, {
      container: HOME,
      folders: true,
      alsoReads: EARLIER,
      references: ['stepOf'],
      ...(remember === undefined ? {} : { remember }),
      onAuthRequired: () => options.onLost?.(),
      ...options.sync,
    })
    const rows = this.synced.rows.subscribeChanges(() => this.rebuild())
    const folders = this.synced.folders.subscribeChanges(() => this.rebuild())
    this.stops.push(() => rows.unsubscribe(), () => folders.unsubscribe(), this.synced.onStatus(() => this.rebuild()))
    if (typeof window !== 'undefined') {
      const online = () => {
        this.state.offline = typeof navigator !== 'undefined' && navigator.onLine === false
        this.rebuild()
      }
      window.addEventListener('online', online)
      window.addEventListener('offline', online)
      this.stops.push(() => window.removeEventListener('online', online), () => window.removeEventListener('offline', online))
      online()
    }
  }

  /** Resolves when something can be shown, and rejects when the first open fails. */
  get opened(): Promise<void> {
    return this.loading
  }

  /** Waits for the device copy, then shows it and checks the server. Started by `open`, outside the constructor. */
  private load(client: Client, remember: Remembered | undefined, options: OpenOptions): void {
    this.loading = this.synced.ready.then(() => {
      this.state.loaded = true
      this.rebuild()
      if (!this.synced.fresh) this.check()
      this.openStatuses(client, remember, options)
    }, (error: unknown) => {
      throw error instanceof LwsError && error.status === 401 ? new LostAccess('The connection to Hypersona has ended') : error
    })
  }

  /**
   * Opens the statuses once the to-dos show, so the board never waits for them. They are a kind of their own: a
   * connection made before Folio Tasks asked for them keeps the to-dos and shows the four default statuses.
   */
  private openStatuses(client: Client, remember: Remembered | undefined, options: OpenOptions): void {
    if (this.stops.length === 0) return
    const synced = openSync(client, statusShape, {
      container: STATUSES,
      alsoReads: EARLIER_STATUSES,
      ...(remember === undefined ? {} : { remember }),
      onAuthRequired: () => options.onLost?.(),
      ...options.sync,
    })
    this.statusSynced = synced
    const rows = synced.rows.subscribeChanges(() => this.rebuild())
    this.stops.push(() => rows.unsubscribe(), synced.onStatus(() => this.rebuild()), () => synced.close())
    synced.ready.then(() => {
      this.state.statusesState = 'ready'
      this.rebuild()
    }, () => {
      this.state.statusesState = 'unavailable'
      this.rebuild()
    })
  }

  private get statusSync(): Synced<Status> {
    if (this.statusSynced === undefined || this.state.statusesState !== 'ready') {
      throw new Error('This list can’t have its own statuses yet')
    }
    return this.statusSynced
  }

  /** Opens the person's to-dos. The notebook is there at once; `opened` says when there is something to show. */
  static open(client: Client, remember?: Remembered, options: OpenOptions = {}): Notebook {
    const notebook = new Notebook(client, remember, options)
    notebook.load(client, remember, options)
    return notebook
  }

  /** Shows the thin line while the server is checked after the device copy was shown. */
  private check(): void {
    this.state.checking = true
    this.synced.refresh()
      .catch(() => undefined)
      .finally(() => {
        this.state.checking = false
        this.rebuild()
      })
  }

  /** Reads what changed on the server now, as when the page comes back into view. */
  async sync(): Promise<void> {
    await Promise.all([this.synced.refresh(), this.state.statusesState === 'ready' ? this.statusSynced?.refresh() : undefined])
  }

  /** Sends what waits now, after connecting again. */
  retryNow(): void {
    this.synced.retryNow()
    this.statusSynced?.retryNow()
  }

  /** Changes on this device that the server does not have yet. */
  pending(): number {
    return this.synced.pending() + (this.statusSynced?.pending() ?? 0)
  }

  /** Waits until every change so far is stored, or waits for the network. */
  async flush(): Promise<void> {
    await Promise.all([this.synced.flush(), this.statusSynced?.flush()])
  }

  /** Removes the copy on this device and what the app remembered, as when the person disconnects. */
  async forget(): Promise<void> {
    const statuses = this.statusSynced
    this.close()
    await Promise.all([this.synced.disconnect(), statuses?.disconnect().catch(() => undefined)])
  }

  close(): void {
    this.stops.splice(0).forEach(stop => stop())
    this.synced.close()
  }

  /** The key the page knows a row by: the one it first had here. */
  private shown(key: string): string {
    return this.firstKeys.get(key) ?? key
  }

  /**
   * The key the page knows a to-do or a list by, for a key kept from before, such as a link in a document: the key it
   * has now, or the one it first had on this page.
   */
  keyOf(key: string): string {
    return this.shown(this.synced.currentKey(key))
  }

  private learnKeys(): void {
    for (const key of [...this.own, ...this.ownLists]) {
      const now = this.synced.currentKey(key)
      if (now !== key) this.firstKeys.set(now, key)
    }
    const statuses = this.statusSynced
    if (statuses === undefined) return
    for (const key of this.ownStatuses) {
      const now = statuses.currentKey(key)
      if (now !== key) this.firstKeys.set(now, key)
    }
  }

  /** The to-dos a held delete leaves out, by address or by key. */
  private readonly hidden = new Set<string>()

  private rebuild(): void {
    this.learnKeys()
    const rows = this.synced.rows.toArray as Row<Todo>[]
    const keys = new Set(rows.map(row => this.shown(row.key)))
    if (this.synced.fresh) {
      if (this.baseline === undefined) {
        this.baseline = new Set(keys)
      }
      else {
        for (const key of keys) {
          if (!this.baseline.has(key) && !this.own.has(key)) this.freshKeys.add(key)
          this.baseline.add(key)
        }
      }
    }
    const items: Item[] = rows.map(row => this.item(row))
    // A to-do the server refused to add is not among the rows; it stays on screen until the person decides.
    // The SDK keeps it on the device, so it is here again after a reload.
    for (const failure of this.synced.failures()) {
      if (failure.kind !== 'insert' || failure.wanted === undefined || keys.has(this.shown(failure.key))) continue
      // Added on this device, also before a reload: once stored it keeps its key here, and never counts as arriving.
      this.own.add(failure.key)
      items.push(this.item(failure.wanted))
    }
    const gone = new Set(items.filter(item => this.hidden.has(item.key) || this.hidden.has(item.entity.resource ?? item.key)).map(item => item.key))
    this.state.items = items.filter(item => !gone.has(item.key) && !gone.has(item.entity.data.stepOf ?? ''))
    this.state.lists = this.synced.folders.toArray.map(folder => ({
      container: this.shown(folder.key),
      title: folder.title,
      ...(folder.container === undefined ? {} : { address: folder.container }),
    }))
    this.state.statuses = ((this.statusSynced?.rows.toArray ?? []) as Row<Status>[]).map(row => ({
      key: this.shown(row.key),
      resource: row.resource,
      name: row.data.name,
      group: row.data.group,
      position: row.data.position,
      ...(row.data.color === undefined ? {} : { color: row.data.color }),
      list: row.data.list,
      stored: true,
    }))
    this.noticeRefusedStatuses()
    this.linkStored()
  }

  /**
   * Hypersona answers a search for a kind the connection does not cover with nothing, and refuses the write. A refused
   * status means the connection was made before Folio Tasks asked for statuses: the list goes back to the defaults,
   * and the dialog offers to connect again.
   */
  private noticeRefusedStatuses(): void {
    const synced = this.statusSynced
    if (synced === undefined || this.state.statusesState !== 'ready') return
    const refused = [...this.ownStatuses].filter(key => synced.failure(key)?.status === 403)
    if (refused.length === 0) return
    this.state.statusesState = 'unavailable'
    for (const key of refused) {
      this.ownStatuses.delete(key)
      synced.dismiss(key)
    }
    for (const item of this.changeable(this.state.items)) {
      if (item.entity.data.status !== undefined && refused.includes(item.entity.data.status)) this.synced.update(item.key, { status: undefined })
    }
    this.state.statuses = this.state.statuses.filter(each => !refused.includes(each.key))
  }

  /**
   * A to-do moved to a status the server did not have yet links to the status's key. Once the status is stored, the
   * link becomes its address, the one other apps can follow.
   */
  private linkStored(): void {
    const stored = new Map(this.state.statuses.filter(each => each.resource !== undefined && each.resource !== each.key)
      .map(each => [each.key, each.resource!]))
    if (stored.size === 0) return
    for (const item of this.changeable(this.state.items)) {
      const link = item.entity.data.status
      const address = link === undefined ? undefined : stored.get(link)
      if (address !== undefined) this.synced.update(item.key, { status: address })
    }
  }

  /** True for a to-do the server refused to add: it is on screen, but the SDK has no row of it to change. */
  private isRefusedNew(key: string): boolean {
    return this.synced.failure(key)?.kind === 'insert'
  }

  /** Says what to do first about a to-do the server refused to add. A step is in no list, so it has no Try again. */
  private mustBeTaken(item: Item): void {
    if (!this.isRefusedNew(item.key)) return
    throw new Error(isStep(item)
      ? 'Hypersona has not taken this step yet. Delete it and add it again.'
      : 'Hypersona has not taken this to-do yet. Choose Try again first, in the list or the week.')
  }

  /** The to-dos a change of the whole list or column can reach: one the server refused to add stays as it was made. */
  private changeable(items: Item[]): Item[] {
    return items.filter(item => !this.isRefusedNew(item.key))
  }

  private item(row: Row<Todo>): Item {
    const failure = this.synced.failure(row.key)
    const conflict = this.synced.conflict(row.key)
    const status = this.synced.status(row.key)
    // A refused change stays on screen as the person made it, marked, until they try again or undo it.
    const held = failure?.wanted?.data ?? row.data
    // A step names its to-do by the key the page knows it by.
    const data = held.stepOf === undefined || this.shown(held.stepOf) === held.stepOf ? held : { ...held, stepOf: this.shown(held.stepOf) }
    const key = this.shown(row.key)
    let mark: Mark | undefined
    if (failure !== undefined) mark = 'failed'
    else if (conflict !== undefined) mark = 'conflict'
    else if (status === 'waiting' || (status === 'saving' && this.state.offline)) mark = 'not-saved'
    return {
      key,
      entity: { ...(row.resource === undefined ? {} : { resource: row.resource }), data },
      ...(row.folder === undefined ? {} : { container: this.shown(row.folder) }),
      fresh: this.freshKeys.has(key),
      ...(status === 'synced' ? {} : { pending: true }),
      ...(mark === undefined ? {} : { mark }),
      ...(failure === undefined ? {} : { failure }),
      ...(conflict === undefined ? {} : { conflict }),
    }
  }

  /** The to-do is open on screen, so it no longer counts as new. */
  seen(item: Item): void {
    this.freshKeys.delete(item.key)
    item.fresh = false
  }

  addList(title: string): List {
    const folder = this.synced.addFolder(title.trim())
    this.ownLists.add(folder.key)
    this.rebuild()
    return { container: folder.key, title: folder.title }
  }

  /** Adds a to-do to a list, or to the Inbox when no list is named. */
  /** Adds a to-do. With `from`, the key of a stored to-do, it is that to-do's copy and keeps what another app stored on it. */
  add(name: string, container: string | undefined, detail: Partial<Todo> = {}, from?: string): Item {
    const data: Todo = {
      name: name.trim(),
      actionStatus: 'PotentialActionStatus',
      dateCreated: new Date().toISOString(),
      ...detail,
    }
    const row = this.synced.insert(data, { ...(container === undefined ? {} : { folder: container }), ...(from === undefined ? {} : { from }) })
    this.own.add(row.key)
    // The insert redraws the rows before the key is known as this app's own.
    this.freshKeys.delete(row.key)
    this.rebuild()
    return this.state.items.find(item => item.key === row.key) ?? this.item(row)
  }

  addStep(parent: Item, name: string): Item {
    // The step would be stored with a link to a to-do that has no address yet, and nothing mends that link later.
    this.mustBeTaken(parent)
    return this.add(name, parent.container, { stepOf: parent.key })
  }

  /** Changes a to-do. A value of `undefined` takes the property out of the stored document. */
  change(item: Item, patch: Partial<Record<keyof Todo, Todo[keyof Todo] | undefined>>): void {
    const clean: Record<string, unknown> = {}
    for (const [name, value] of Object.entries(patch)) {
      clean[name] = value === '' || value === false ? undefined : value
    }
    this.mustBeTaken(item)
    this.freshKeys.delete(item.key)
    this.synced.update(item.key, clean)
  }

  /** Ticks a to-do off, or brings it back: it takes the first status of Done, or of Not started. */
  setDone(item: Item, done: boolean): void {
    const group: Group = done ? 'CompletedActionStatus' : 'PotentialActionStatus'
    const status = ordered(this.statusesOf(item.container)).find(each => each.group === group)!
    this.setStatus(item, status)
  }

  /** Puts a to-do in a status: the link, the group, and done or not for the apps that read only that. */
  setStatus(item: Item, status: BoardStatus): void {
    this.change(item, patchFor(status, item.entity.data))
  }

  /** The statuses of a list, in board order. A list with none stored, the Inbox, and a smart list have the four defaults. */
  statusesOf(listKey: string | undefined): BoardStatus[] {
    const address = this.addressOf(listKey)
    const stored = address === undefined ? [] : this.state.statuses.filter(each => sameAddress(each.list, address))
    return ordered(stored.length > 0 ? stored : defaults())
  }

  /** True when the person can change the statuses of this list: it is stored, and Hypersona lets the app keep statuses. */
  canEditStatuses(listKey: string | undefined): boolean {
    return this.state.statusesState === 'ready' && this.addressOf(listKey) !== undefined
  }

  /** The to-dos of a list that show in a status, steps left out. */
  inStatus(listKey: string, status: BoardStatus): Item[] {
    const statuses = this.statusesOf(listKey)
    return this.state.items.filter(item => item.container === listKey && !isStep(item)
      && statusOf(item.entity.data, statuses)?.key === status.key)
  }

  /** Adds a status at the end of a group. */
  addStatus(listKey: string, group: Group, name: string): BoardStatus {
    const list = this.materialize(listKey)
    const position = Math.max(-1, ...list.filter(each => each.group === group).map(each => each.position)) + 1
    const data: Status = { name: name.trim(), group, position, color: hexOf('grey'), list: this.addressOf(listKey)! }
    const row = this.statusSync.insert(data)
    this.ownStatuses.add(row.key)
    this.rebuild()
    const made: ListStatus = { key: row.key, name: data.name, group, position, color: data.color!, list: data.list, stored: true }
    if (!this.state.statuses.some(each => each.key === row.key)) this.state.statuses = [...this.state.statuses, made]
    return made
  }

  /** Renames a status or gives it another colour. */
  updateStatus(listKey: string, status: BoardStatus, patch: { name?: string, color?: string }): void {
    const clean: Partial<Status> = {}
    if (patch.name !== undefined && patch.name.trim() !== '') clean.name = patch.name.trim()
    if (patch.color !== undefined) clean.color = patch.color
    if (Object.keys(clean).length === 0) return
    // A default status is stored with the change in it, rather than stored and then changed: one write instead of two.
    if (!status.stored && !this.statusesOf(listKey).some(each => each.stored)) {
      this.materialize(listKey, { group: status.group, patch: clean })
      return
    }
    const target = this.storedFor(listKey, status)
    this.statusSync.update(target.key, clean)
    this.rebuild()
  }

  /** Moves a status one place earlier or later within its group: the board's column moves left or right. */
  moveStatus(listKey: string, status: BoardStatus, by: -1 | 1): void {
    const target = this.storedFor(listKey, status)
    const group = this.statusesOf(listKey).filter(each => each.group === target.group)
    const from = group.findIndex(each => each.key === target.key)
    const to = from + by
    if (from < 0 || to < 0 || to >= group.length) return
    ;[group[from], group[to]] = [group[to]!, group[from]!]
    this.renumber(group)
  }

  /** Moves a status to another place within its group, as dragging it in the list of statuses does. */
  placeStatus(listKey: string, status: BoardStatus, index: number): void {
    const target = this.storedFor(listKey, status)
    const group = this.statusesOf(listKey).filter(each => each.group === target.group && each.key !== target.key)
    group.splice(Math.max(0, Math.min(index, group.length)), 0, target)
    this.renumber(group)
  }

  /** Puts a status in another group, at its end. Its to-dos go with it. The last status of a group stays. */
  regroupStatus(listKey: string, status: BoardStatus, group: Group): void {
    const target = this.storedFor(listKey, status)
    if (target.group === group || lastOfGroup(target, this.statusesOf(listKey))) return
    const todos = this.inStatus(listKey, target)
    const position = Math.max(-1, ...this.statusesOf(listKey).filter(each => each.group === group).map(each => each.position)) + 1
    this.statusSync.batch(() => {
      this.statusSync.update(target.key, { group, position })
    })
    const moved: BoardStatus = { ...target, group, position }
    for (const item of this.changeable(todos)) this.setStatus(item, moved)
    this.rebuild()
  }

  /** Deletes a status. Its to-dos move to the first other status of its group. The last status of a group stays. */
  removeStatus(listKey: string, status: BoardStatus): void {
    const target = this.storedFor(listKey, status)
    const statuses = this.statusesOf(listKey)
    const heir = heirOf(target, statuses)
    if (heir === undefined || lastOfGroup(target, statuses)) return
    for (const item of this.changeable(this.inStatus(listKey, target))) this.setStatus(item, heir)
    this.statusSync.remove(target.key)
    this.rebuild()
  }

  private addressOf(listKey: string | undefined): string | undefined {
    return listKey === undefined ? undefined : this.state.lists.find(list => list.container === listKey)?.address
  }

  /**
   * The list's stored statuses. A list that still shows the defaults gets them stored first, one per group, so a
   * change to one status keeps the other three.
   */
  private materialize(listKey: string, change?: { group: Group, patch: Partial<Status> }): BoardStatus[] {
    const address = this.addressOf(listKey)
    if (address === undefined) throw new Error('This list can’t have its own statuses until it is saved')
    const shown = this.statusesOf(listKey)
    if (shown.some(each => each.stored)) return shown
    // The inserted rows, as inserted: a browser may show them in the rows a moment later.
    const made: ListStatus[] = []
    this.statusSync.batch(() => {
      for (const each of DEFAULTS) {
        const data: Status = {
          name: each.name, group: each.group, position: 0, color: hexOf(each.tone), list: address,
          ...(change?.group === each.group ? change.patch : {}),
        }
        const row = this.statusSync.insert(data)
        this.ownStatuses.add(row.key)
        made.push({ key: row.key, name: data.name, group: data.group, position: 0, color: data.color!, list: address, stored: true })
      }
    })
    this.rebuild()
    const known = new Set(this.state.statuses.map(each => each.key))
    this.state.statuses = [...this.state.statuses, ...made.filter(each => !known.has(each.key))]
    return this.statusesOf(listKey)
  }

  /** The stored status a change applies to: a default status stands for the stored status of its group. */
  private storedFor(listKey: string, status: BoardStatus): BoardStatus {
    const list = this.materialize(listKey)
    const target = status.stored ? list.find(each => each.key === status.key) : list.find(each => each.group === status.group)
    if (target === undefined) throw new Error('That status is no longer there')
    return target
  }

  /** Gives the statuses of a group the positions 0, 1, 2… in the order given, writing only what changed. */
  private renumber(group: BoardStatus[]): void {
    this.statusSync.batch(() => {
      group.forEach((each, index) => {
        if (each.position !== index) this.statusSync.update(each.key, { position: index })
      })
    })
    this.rebuild()
  }

  /**
   * Moves a to-do and its steps to another list, or to the Inbox when no list is named. A list is a container, so the
   * to-do is added there under a new address and the old documents are deleted. The screen shows the move at once;
   * each create carries its own Idempotency-Key, so a retry after a lost answer adds no second copy. Properties
   * another app stored on the to-do travel with it.
   */
  move(item: Item, container: string | undefined): Item {
    if (item.container === container) return item
    const steps = this.steps(item)
    let moved = item
    // One write, stored in order: the copies first, then the deletes. A copy refused for good stops the deletes, and
    // the to-do stays where it was.
    this.synced.batch(() => {
      // A status belongs to one list: the to-do keeps its group and shows in the first status of it there.
      moved = this.add(item.entity.data.name, container, without(without(item.entity.data, 'name'), 'status'), item.key)
      for (const step of steps) this.add(step.entity.data.name, container, { ...without(step.entity.data, 'name'), stepOf: moved.key }, step.key)
      this.remove(item, steps)
    })
    this.rebuild()
    return this.state.items.find(each => each.key === moved.key) ?? moved
  }

  /** Deletes a to-do and its steps. */
  remove(item: Item, steps: Item[] = this.steps(item)): void {
    for (const target of [...steps, item]) {
      if (this.isRefusedNew(target.key)) this.synced.dismiss(target.key)
      else this.synced.remove(target.key)
    }
    this.rebuild()
  }

  /** What `HeldDeletes` does with a to-do and its steps, by its address, or by its key while it has none. */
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
      // Its steps are found among what is shown.
      this.hidden.delete(name)
      this.rebuild()
      const key = this.keyOf(name)
      const item = this.state.items.find(each => each.key === key || each.entity.resource === name)
      if (item !== undefined) this.remove(item)
    },
    nameNow: name => rowNamed(this.synced, name)?.resource ?? this.synced.currentKey(name),
  }

  /** Sends a change the server refused again. A new list that was refused too goes first: the to-do is stored in it. */
  retry(item: Item): void {
    const list = item.container
    if (list !== undefined && this.synced.failure(list)?.kind === 'insert') {
      this.ownLists.add(list)
      this.synced.retry(list)
    }
    const original = this.originalOf(item)
    if (original === undefined) {
      this.synced.retry(item.key)
    }
    else {
      // As the to-do and its steps are now: the copy is older than what the person or another app did since. Nothing of
      // the move was stored, as this copy goes first.
      this.synced.dismiss(item.key)
      this.move(original, item.container)
    }
    this.rebuild()
  }

  /** The to-do that a refused copy was to replace, when it is still there. A step's copy has none: its to-do is stored. */
  private originalOf(copy: Item): Item | undefined {
    if (isStep(copy)) return undefined
    const removed = new Set((copy.failure?.notSent ?? []).filter(each => each.kind === 'delete').map(each => this.shown(each.key)))
    return this.state.items.find(each => removed.has(each.key) && !isStep(each))
  }

  /** Drops a change the server refused, or keeps the other app's version of a conflict. */
  undo(item: Item): void {
    this.synced.dismiss(item.key)
    this.rebuild()
  }

  /** Writes this device's version of a conflict after all. */
  useMine(item: Item): void {
    this.synced.useMine(item.key)
    this.rebuild()
  }

  steps(item: Item): Item[] {
    return this.state.items
      .filter(other => other.entity.data.stepOf === item.key)
      .sort((left, right) => left.entity.data.dateCreated.localeCompare(right.entity.data.dateCreated))
  }

  /** The document as Hypersona keeps it, for the raw data tab. */
  async stored(item: Item): Promise<string | undefined> {
    if (item.entity.resource === undefined) return undefined
    return (await this.client.lws.read(item.entity.resource)).text
  }
}

function without<T extends object, K extends keyof T>(value: T, key: K): Omit<T, K> {
  const { [key]: _, ...rest } = value
  return rest
}

export function isDone(item: Item): boolean {
  return item.entity.data.actionStatus === 'CompletedActionStatus'
}

/** Lists name their address with or without the closing slash; a status written by another app may differ. */
function sameAddress(left: string, right: string): boolean {
  return withoutTrailing(left, '/') === withoutTrailing(right, '/')
}

function isStep(item: Item): boolean {
  return item.entity.data.stepOf !== undefined
}

/** The to-dos of a list or a smart list, steps left out, newest first. */
export function shown(notebook: Notebook, selection: Selection, now: Date = new Date()): Item[] {
  const lists = new Set(notebook.state.lists.map(list => list.container))
  const due = (item: Item, within: number) => item.entity.data.due !== undefined && daysFromToday(item.entity.data.due, now) <= within
  const match = (item: Item): boolean => {
    if ('list' in selection) return item.container === selection.list
    switch (selection.smart) {
      case 'inbox': return item.container === undefined || !lists.has(item.container)
      case 'starred': return item.entity.data.starred === true
      case 'today': return due(item, 0)
      case 'week': return due(item, 6)
    }
  }
  return notebook.state.items
    .filter(item => !isStep(item) && match(item))
    .sort((left, right) => right.entity.data.dateCreated.localeCompare(left.entity.data.dateCreated))
}

/** How many open to-dos a list or smart list holds: the number beside its name. */
export function openCount(notebook: Notebook, selection: Selection, now: Date = new Date()): number {
  return shown(notebook, selection, now).filter(item => !isDone(item)).length
}

/** What a new to-do gets when it is added while a smart list is open. */
export function detailFor(selection: Selection, now: Date = new Date()): Partial<Todo> {
  if ('list' in selection) return {}
  if (selection.smart === 'starred') return { starred: true }
  if (selection.smart === 'today') return { due: dueToday(now) }
  return {}
}

export function title(notebook: Notebook, selection: Selection): string {
  if ('list' in selection) {
    return notebook.state.lists.find(list => list.container === selection.list)?.title ?? 'List'
  }
  return { inbox: 'Inbox', starred: 'Starred', today: 'Today', week: 'This week' }[selection.smart]
}

/** The names of the properties a conflict is about, for the side-by-side notice. */
export function conflicting(item: Item): (keyof Todo & string)[] {
  return Object.keys(item.conflict?.mine ?? {}) as (keyof Todo & string)[]
}
