import { reactive } from 'vue'
import type { Client, FileData } from '@hypersona-org/sdk'
import { LwsError } from '@hypersona-org/sdk'
import type { Row, Synced, SyncOptions } from '@hypersona-org/sdk/sync'
import { openFileSync } from '@hypersona-org/sdk/sync'
import { shownTitle } from '@/docs/details'
import { documentKind } from '@/docs/library'
import { HOME as DOCS_HOME } from '@/docs/vocab'
import type { MemoryData, MemoryKind, SyncOverrides } from './memory'
import { MEMORIES, YOU, forgetMemories, groupOf, kindAddress, openMemories, plain, split, writerName } from './memory'

export interface Memory {
  /** Its address once stored, a temporary key before: {@link MemoryStore.keyOf} follows it. */
  key: string
  resource?: string
  group: string
  /** The memory in plain words. */
  text: string
  /** The person wrote it themselves, in Folio or another app. */
  mine: boolean
  /** The assistant or app that wrote it, when the memory says. */
  writer?: string
  learned?: string
  /** What stands in the way of the last change to it. */
  problem?: { kind: 'failed' | 'conflict', text: string }
}

/** A page of Folio Docs, for the sidebar. */
export interface DocLink {
  resource: string
  title: string
}

interface State {
  /** `refused`: the person has not let Folio see memories. */
  phase: 'loading' | 'refused' | 'ready'
  memories: Memory[]
  pages: DocLink[]
  /** A new or deleted memory the server refused. */
  refused?: string
  offline: boolean
}

export interface MemoryStoreOptions {
  onLost?: () => void
  /** Folio's own client id, to tell the person's change in Folio from an assistant's. */
  clientId?: string
  sync?: SyncOverrides
}

/** Thrown when the server no longer accepts the app's token. */
export class LostAccess extends Error {}

const statusOf = (error: unknown) => (error instanceof LwsError ? error.status : undefined)

/** What assistants remember about the person, kept on this device by the SDK's offline-first sync. */
export class MemoryStore {
  readonly state: State = reactive({ phase: 'loading', memories: [], pages: [], offline: false })
  private readonly client: Client
  private readonly options: MemoryStoreOptions
  private memories?: Synced<MemoryData>
  private docs?: Synced<FileData<{ title: string }>>
  private readonly stops: (() => void)[] = []
  /** The memories added or deleted on this page, by key, with their words: a refused one has no row to say so on. */
  private readonly sent = new Map<string, string>()
  private closed = false

  constructor(client: Client, options: MemoryStoreOptions = {}) {
    this.client = client
    this.options = options
    const online = () => { this.state.offline = navigator.onLine === false }
    online()
    window.addEventListener('online', online)
    window.addEventListener('offline', online)
    this.stops.push(() => window.removeEventListener('online', online), () => window.removeEventListener('offline', online))
  }

  /**
   * Opens the memories, or finds that Folio may not see them. It asks first: opening the sync would make a folder for
   * memories, and show the copy on this device, also after the person took the access back.
   */
  async open(): Promise<void> {
    this.openDocs()
    if (!await this.allowed()) {
      if (this.closed) return
      this.state.phase = 'refused'
      await this.forgetCopy()
      return
    }
    if (this.closed) return
    const memories = openMemories(this.client, { onAuthRequired: () => this.options.onLost?.(), ...this.options.sync })
    this.memories = memories
    const rows = memories.rows.subscribeChanges(() => this.rebuild())
    this.stops.push(() => rows.unsubscribe(), memories.onStatus(() => this.rebuild()))
    try {
      await memories.ready
    }
    catch (error) {
      throw statusOf(error) === 401 ? new LostAccess('The connection to Hypersona has ended') : error
    }
    this.state.phase = 'ready'
    this.rebuild()
  }

  /** Whether the person lets Folio read memories. Without a network, the copy on this device answers. */
  private async allowed(): Promise<boolean> {
    try {
      const { search } = await this.client.lws.storage(this.client.base, this.client.persona)
      if (search !== undefined) await this.client.lws.search(search, { 'http://purl.org/dc/terms/conformsTo': [MEMORIES] })
      return true
    }
    catch (error) {
      const status = statusOf(error)
      if (status === 401) throw new LostAccess('The connection to Hypersona has ended')
      // Hypersona answers a search for a kind the connection does not give as not found.
      return status !== 403 && status !== 404
    }
  }

  /** The person took the access back: the copy on this device goes too. */
  private async forgetCopy(): Promise<void> {
    await forgetMemories(this.client, this.options.sync).catch(() => undefined)
  }

  /** The pages of Folio Docs for the sidebar: the copy Docs itself keeps. The page works without them. */
  private openDocs(): void {
    const docs = openFileSync(this.client, documentKind, { container: DOCS_HOME, folders: true, ...this.options.sync } as SyncOptions<FileData<{ title: string }>>)
    this.docs = docs as unknown as Synced<FileData<{ title: string }>>
    docs.ready.catch(() => undefined)
    const rows = docs.rows.subscribeChanges(() => this.rebuildPages())
    this.stops.push(() => rows.unsubscribe())
  }

  keyOf(key: string): string {
    return this.memories?.currentKey(key) ?? key
  }

  /** What the person edits: the text as it is stored, without any front matter. */
  textOf(memory: Memory): string {
    return split(this.row(memory.key)?.data.body ?? '').text
  }

  /** Changes the text. Who wrote the memory, and its other details, stay. Answers how to undo it. */
  change(memory: Memory, text: string): () => void {
    const before = this.row(memory.key)?.data.body ?? ''
    this.memories!.update(memory.key, { body: split(before).front + text.trim() })
    return () => this.memories!.update(this.keyOf(memory.key), { body: before })
  }

  add(text: string, kind: MemoryKind): string {
    const row = this.memories!.insert({ body: text.trim(), kind: kindAddress(kind), writer: YOU, learned: new Date().toISOString() })
    this.sent.set(row.key, plain(text))
    this.rebuild()
    return row.key
  }

  /** Deletes a memory. Answers how to undo it: only the owner can bring a deleted one back, so Folio saves it again. */
  remove(memory: Memory): () => void {
    const data = this.row(memory.key)?.data
    this.sent.set(memory.key, memory.text)
    this.memories!.remove(memory.key)
    return () => {
      if (data === undefined) return
      const row = this.memories!.insert({ ...data })
      this.sent.set(row.key, memory.text)
      this.rebuild()
    }
  }

  /** True when the last change to the memory was made in Folio, and an assistant or another app wrote it first. */
  async changedHere(memory: Memory): Promise<boolean> {
    if (memory.resource === undefined || this.options.clientId === undefined) return false
    try {
      const { created, modified } = await this.client.authors(memory.resource)
      return modified?.app === this.options.clientId && created?.app !== this.options.clientId
    }
    catch {
      return false
    }
  }

  /** Sends a refused change again, or writes this device's text over the other one. */
  retry(memory: Memory): void {
    if (memory.problem?.kind === 'conflict') this.memories!.useMine(memory.key)
    else this.memories!.retry(memory.key)
  }

  dismiss(memory: Memory): void {
    this.memories!.dismiss(memory.key)
  }

  dismissRefused(): void {
    for (const key of this.sent.keys()) {
      if (this.memories!.failure(key) === undefined) continue
      this.memories!.dismiss(key)
      this.sent.delete(key)
    }
    this.rebuild()
  }

  async flush(): Promise<void> {
    await this.memories?.flush()
  }

  /** Removes the copies on this device and the changes still waiting, as when the person disconnects. */
  async forget(): Promise<void> {
    this.close()
    await Promise.all([this.memories === undefined ? this.forgetCopy() : this.memories.disconnect(), this.docs?.disconnect()])
  }

  close(): void {
    this.closed = true
    this.stops.splice(0).forEach(stop => stop())
    this.memories?.close()
    this.docs?.close()
  }

  private row(key: string): Row<MemoryData> | undefined {
    return this.memories?.rows.get(this.keyOf(key)) as Row<MemoryData> | undefined
  }

  private rebuild(): void {
    const { memories } = this
    if (memories === undefined) return
    this.state.memories = (memories.rows.toArray as Row<MemoryData>[])
      .map(row => this.memoryOf(row, memories))
      .sort((a, b) => (b.learned ?? '').localeCompare(a.learned ?? '') || a.text.localeCompare(b.text))
    const refused = [...this.sent].find(([key]) => memories.failure(key) !== undefined && this.row(key) === undefined)
    this.state.refused = refused?.[1]
  }

  private memoryOf(row: Row<MemoryData>, memories: Synced<MemoryData>): Memory {
    const { data } = row
    const writer = writerName(data.writer)
    const failure = memories.failure(row.key)
    const problem: Memory['problem'] = memories.conflict(row.key) !== undefined
      ? { kind: 'conflict', text: 'This changed somewhere else at the same time. You see that version.' }
      : failure === undefined ? undefined : { kind: 'failed', text: `Hypersona did not take your change${failure.detail === undefined ? '.' : `: ${failure.detail}`}` }
    return {
      key: row.key,
      ...(row.resource === undefined ? {} : { resource: row.resource }),
      group: groupOf(data.kind),
      text: plain(data.body),
      mine: data.writer?.trim().toLowerCase() === YOU,
      ...(writer === undefined ? {} : { writer }),
      ...(data.learned === undefined ? {} : { learned: data.learned }),
      ...(problem === undefined ? {} : { problem }),
    }
  }

  private rebuildPages(): void {
    this.state.pages = (this.docs!.rows.toArray as Row<FileData<{ title: string }>>[])
      .flatMap(row => (row.resource === undefined ? [] : [{ resource: row.resource, title: shownTitle({ ...(row.data.title === undefined ? {} : { title: row.data.title }), mentions: [] }, row.data.body) }]))
      .sort((a, b) => a.title.localeCompare(b.title))
  }
}
