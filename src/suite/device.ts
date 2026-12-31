import type { Client, FileKind, Remembered, ShapeBinding } from '@hypersona-org/sdk'
import { createClient } from '@hypersona-org/sdk'
import type { SyncOptions, Synced } from '@hypersona-org/sdk/sync'
import { openFileSync, openSync } from '@hypersona-org/sdk/sync'
import { DECK, HOME as DOCS_HOME, PAGE } from '@/docs/vocab'
import { basesKey } from '@/docs/bases'
import { leftKey } from '@/docs/left'
import { personShape } from '@/generated/person'
import { statusShape } from '@/generated/status'
import { suggestionShape } from '@/generated/suggestion'
import { todoShape } from '@/generated/todo'
import { HOME as MEMORIES_HOME, memoryFile } from '@/memories/memory'
import type { SyncOverrides } from '@/memories/memory'
import { HOME as TASKS_HOME, STATUSES } from '@/notebook'
import { DECK_FOLDER } from '@/slides/access'
import { heldKey } from './held'
import type { FolioPartId } from './parts'
import { FOLIO_PARTS } from './parts'
import { recentKey } from './switcher'

/**
 * What the parts of Folio keep on this device, so a disconnect in one of them clears them all. A part is loaded only
 * when it opens, and one that is not open cannot clear its own.
 */
interface Copy {
  parts: readonly FolioPartId[]
  open: (client: Client, options: SyncOverrides) => Pick<Synced<unknown>, 'ready' | 'disconnect'>
}

const things = (shape: unknown, container?: string): Copy['open'] => (client, options) =>
  openSync(client, shape as ShapeBinding<unknown>, { ...options, ...(container === undefined ? { anywhere: true } : { container }) } as SyncOptions<unknown>)

/** Only what names the copy: the parts that show these files have their details, in chunks of their own. */
const files = (iri: string, name: string, container?: string): Copy['open'] => (client, options) =>
  openFileSync(client, { iri, name, mediaType: 'text/markdown' } as FileKind<unknown>, { ...options, ...(container === undefined ? { anywhere: true } : { container }) } as SyncOptions<never>)

/**
 * Every copy, by its kind and the folder it is opened with. A part that keeps one more adds it here: App.test.ts opens
 * every part, looks which copies there are, and wants all of them gone after a disconnect.
 */
export const COPIES: readonly Copy[] = [
  { parts: ['home', 'tasks', 'docs', 'slides', 'memories'], open: things(todoShape, TASKS_HOME) },
  { parts: ['tasks'], open: things(statusShape, STATUSES) },
  { parts: ['home', 'tasks', 'docs', 'slides', 'memories'], open: files(PAGE, 'Document', DOCS_HOME) },
  { parts: ['home', 'docs', 'slides'], open: things(suggestionShape) },
  { parts: ['home', 'docs'], open: things(personShape) },
  { parts: ['home', 'tasks', 'docs', 'memories'], open: files(DECK, 'Deck') },
  { parts: ['slides'], open: files(DECK, 'Deck', DECK_FOLDER) },
  { parts: ['memories'], open: files(memoryFile.iri, memoryFile.name, MEMORIES_HOME) },
]

/** A client that asks Hypersona nothing: the connection is over. */
const closedClient = (base: string, persona: string) => createClient({ base, persona, fetch: () => Promise.reject(new TypeError('Disconnected')) })

/** Forgets where the to-dos and their statuses live, which Tasks keeps so that it opens quicker. */
async function forgetHomes(base: string, persona: string, remember: Remembered): Promise<void> {
  const closed = closedClient(base, persona)
  await Promise.allSettled([
    closed.shape(todoShape, { container: TASKS_HOME, remember }).then(home => home.forget()),
    closed.shape(statusShape, { container: STATUSES, remember }).then(home => home.forget()),
  ])
}

/** Removes copies and the changes in them that still wait. */
async function forgetCopies(copies: readonly Copy[], base: string, persona: string, options: SyncOverrides): Promise<void> {
  const closed = closedClient(base, persona)
  await Promise.allSettled(copies.map(async ({ open }) => {
    const synced = open(closed, { ...options, live: false })
    synced.ready.catch(() => undefined)
    await synced.disconnect()
  }))
}

const DEVICE_KEY = 'folio.device'

/** The personas Folio opened on this device since the last disconnect, and whether one is still under way. */
interface Kept {
  personas: string[]
  leaving?: boolean
}

/** Whether another tab of Folio says that the person disconnects there. */
export function disconnectsElsewhere({ key, newValue }: StorageEvent): boolean {
  return key === DEVICE_KEY && parsed(newValue).leaving === true
}

function parsed(text: string | null | undefined): Kept {
  try {
    const kept = JSON.parse(text ?? '{}') as Partial<Kept> | null
    const personas = Array.isArray(kept?.personas) ? kept.personas.filter(id => typeof id === 'string') : []
    return { personas, ...(kept?.leaving === true ? { leaving: true } : {}) }
  }
  catch {
    return { personas: [] }
  }
}

export class Device {
  private readonly remember: Remembered | undefined
  private readonly options: SyncOverrides

  constructor(remember: Remembered | undefined, options: SyncOverrides = {}) {
    this.remember = remember
    this.options = options
  }

  /** Notes that Folio opens this persona here: the person can switch to another one and disconnect there. */
  opened(persona: string): void {
    const { personas } = this.read()
    if (!personas.includes(persona)) this.write({ personas: [...personas, persona] })
  }

  /**
   * Clears every part, of every persona Folio opened here. The open part clears its own first, so nothing it still does
   * comes after; the others do not wait for it.
   */
  async forget(base: string, persona: string, part: FolioPartId, own: Promise<unknown>): Promise<void> {
    const personas = [...new Set([...this.read().personas, persona])]
    this.write({ personas, leaving: true })
    this.forgetNotes(personas)
    const isOpen = (copy: Copy) => copy.parts.includes(part)
    await Promise.all([
      ...personas.map(id => forgetCopies(id === persona ? COPIES.filter(copy => !isOpen(copy)) : COPIES, base, id, this.options)),
      own.then(() => forgetCopies(COPIES.filter(isOpen), base, persona, this.options)),
      this.forgetHomes(base, personas),
    ])
    this.done(personas)
  }

  /** Finishes a disconnect whose tab was closed before everything was gone. Folio opens nothing before this. */
  async finish(base: string): Promise<void> {
    const { personas, leaving } = this.read()
    if (leaving !== true) return
    await Promise.all([...personas.map(id => forgetCopies(COPIES, base, id, this.options)), this.forgetHomes(base, personas)])
    this.done(personas)
  }

  /** What Folio noted for these personas: the last words of pages, what clashed, and deletes that could still be undone. */
  forgetNotes(personas: readonly string[]): void {
    const notes = personas.flatMap(id => [leftKey(id), basesKey(id), heldKey('tasks', id), heldKey('docs', id), heldKey('slides', id)])
    notes.forEach(note => this.remember?.removeItem(note))
  }

  private async forgetHomes(base: string, personas: readonly string[]): Promise<void> {
    const { remember } = this
    if (remember !== undefined) await Promise.all(personas.map(id => forgetHomes(base, id, remember)))
  }

  /** The notes once more: another tab may have closed, and left one, before it heard of the disconnect. */
  private done(personas: readonly string[]): void {
    this.forgetNotes(personas)
    FOLIO_PARTS.forEach(part => this.remember?.removeItem(recentKey(part)))
    this.remember?.removeItem(DEVICE_KEY)
  }

  private read(): Kept {
    return parsed(this.remember?.getItem(DEVICE_KEY))
  }

  private write(kept: Kept): void {
    try {
      this.remember?.setItem(DEVICE_KEY, JSON.stringify(kept))
    }
    catch {
      // Storage is full or closed: a disconnect then clears the persona it is pressed in.
    }
  }
}
