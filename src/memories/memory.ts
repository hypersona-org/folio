import type { Client, FileData, FileKind } from '@hypersona-org/sdk'
import { createClient } from '@hypersona-org/sdk'
import type { SyncOptions, Synced } from '@hypersona-org/sdk/sync'
import { openFileSync } from '@hypersona-org/sdk/sync'

const NOTES = 'https://hypersona.org/ns/notes#'
const SCHEMA = 'https://schema.org/'

/** The kind Folio asks for and writes: Hypersona's Memory. A grant on it covers every 1.x version. */
export const MEMORY = 'https://hypersona.org/shapehub/notes@1.1.0#Memory'
/** Every version of it, as the type search names them. */
export const MEMORIES = 'https://hypersona.org/shapehub/notes@1#Memory'
/** The folder memories go in when the storage keeps no home for them. */
export const HOME = 'Memories'
/** What Folio writes as the writer of a memory the person typed, as Recall does. */
export const YOU = 'you'

export interface MemoryFields {
  /** The address of its kind: {@link KINDS}. Memories saved in notes 1.0.0 have none. */
  kind: string
  about: string
  aboutPerson: string
  /** Who wrote it, in their own words, such as `claude`. */
  writer: string
  learned: string
  ends: string
}

/** A memory is a Markdown file; what is known about it is in its metadata (notes 1.1.0 `MemoryDetails`). */
export const memoryFile: FileKind<MemoryFields> = {
  iri: MEMORY,
  name: 'Memory',
  mediaType: 'text/markdown',
  details: {
    // The SDK carries addresses in a file's metadata, not enumerations.
    kind: { iri: `${NOTES}memoryKind`, kind: 'iri', required: false },
    about: { iri: `${SCHEMA}about`, kind: 'string', required: false, minLength: 1 },
    aboutPerson: { iri: `${NOTES}aboutPerson`, kind: 'iri', required: false },
    writer: { iri: `${SCHEMA}creator`, kind: 'string', required: false, minLength: 1 },
    learned: { iri: `${SCHEMA}dateCreated`, kind: 'dateTime', required: false },
    ends: { iri: `${SCHEMA}expires`, kind: 'date', required: false },
  },
}

export type MemoryData = FileData<MemoryFields>
export type SyncOverrides = Pick<SyncOptions<unknown>, 'store' | 'outbox' | 'leaderElection' | 'onlineDetector' | 'refreshEvery' | 'broadcast' | 'live'>

export type MemoryKind = 'Preference' | 'Fact' | 'Project' | 'Person'
/** The kinds in the order of the page, with the title of their group and the word for one of them. */
export const KINDS: { id: MemoryKind, group: string, one: string }[] = [
  { id: 'Preference', group: 'Preferences', one: 'Preference' },
  { id: 'Fact', group: 'Facts', one: 'Fact' },
  { id: 'Project', group: 'Projects', one: 'Project' },
  { id: 'Person', group: 'People', one: 'Person' },
]
/** The group of memories without a kind, or with one Folio does not know. */
export const OTHER = 'Other'

export const kindAddress = (kind: MemoryKind): string => `${NOTES}${kind}`
export const groupOf = (address: string | undefined): string => KINDS.find(kind => kindAddress(kind.id) === address)?.group ?? OTHER

export function openMemories(client: Client, options: SyncOverrides & { onAuthRequired?: () => void } = {}): Synced<MemoryData> {
  return openFileSync(client, memoryFile, { container: HOME, ...options } as SyncOptions<MemoryData>)
}

/**
 * Removes the memories kept on this device, and changes to them still waiting, from a part that does not have them open.
 * Memories are sensitive, so a disconnect anywhere in Folio clears them. It asks Hypersona nothing: the connection is over.
 */
export async function forgetMemories(client: Client, options: SyncOverrides = {}): Promise<void> {
  const closed = createClient({ base: client.base, persona: client.persona, fetch: () => Promise.reject(new TypeError('Disconnected')) })
  const synced = openMemories(closed, { ...options, live: false })
  synced.ready.catch(() => undefined)
  await synced.disconnect()
}

const NAMES: Record<string, string> = { claude: 'Claude', chatgpt: 'ChatGPT', gemini: 'Gemini' }

/** The writer as the page names it. Undefined when the memory does not say. */
export function writerName(writer: string | undefined): string | undefined {
  const name = writer?.trim()
  if (name === undefined || name === '' || /^[a-z][a-z0-9+.-]*:/i.test(name)) return undefined
  return NAMES[name.toLowerCase()] ?? name
}

/** "20 December", with the year when it is another one. */
export function day(iso: string | undefined, now = new Date()): string | undefined {
  const then = new Date(iso ?? '')
  if (Number.isNaN(then.getTime())) return undefined
  return then.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(then.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
}

const FRONT = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/

/** A memory saved with YAML front matter, cut in two: the front matter stays as it is when the person changes the text. */
export function split(body: string): { front: string, text: string } {
  const front = FRONT.exec(body)?.[0] ?? ''
  return { front, text: body.slice(front.length).trim() }
}

/** The memory in plain words: without front matter and without the Markdown marks of headings and bold text. */
export function plain(body: string): string {
  const { front, text } = split(body)
  const shown = text.replace(/^#{1,6}[ \t]+/gm, '').replace(/\*\*([^*\n]+)\*\*/g, '$1')
  if (shown !== '') return shown
  const said = /^(?:description|title|name):[ \t]*(\S.*)$/mi.exec(front)?.[1]
  return said?.trim().replace(/^(['"])(.*)\1$/, '$2') ?? ''
}
