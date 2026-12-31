import type { Client, FileKind, Remembered, ShapeBinding } from '@hypersona-org/sdk'
import { createClient } from '@hypersona-org/sdk'
import type { SyncOptions, Synced } from '@hypersona-org/sdk/sync'
import { openFileSync, openSync } from '@hypersona-org/sdk/sync'
import { DECK, HOME as DOCS_HOME, PAGE } from '@/docs/vocab'
import { leftKey } from '@/docs/left'
import { personShape } from '@/generated/person'
import { statusShape } from '@/generated/status'
import { suggestionShape } from '@/generated/suggestion'
import { todoShape } from '@/generated/todo'
import { HOME as MEMORIES_HOME, memoryFile } from '@/memories/memory'
import type { SyncOverrides } from '@/memories/memory'
import { HOME as TASKS_HOME, STATUSES } from '@/notebook'
import { DECK_FOLDER } from '@/slides/access'
import type { FolioPartId } from './parts'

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
  { parts: ['tasks', 'docs'], open: things(todoShape, TASKS_HOME) },
  { parts: ['tasks'], open: things(statusShape, STATUSES) },
  { parts: ['docs', 'memories'], open: files(PAGE, 'Document', DOCS_HOME) },
  { parts: ['docs', 'slides'], open: things(suggestionShape) },
  { parts: ['docs'], open: things(personShape) },
  { parts: ['docs'], open: files(DECK, 'Deck') },
  { parts: ['slides'], open: files(DECK, 'Deck', DECK_FOLDER) },
  { parts: ['memories'], open: files(memoryFile.iri, memoryFile.name, MEMORIES_HOME) },
]

/** Removes copies and the changes in them that still wait. It asks Hypersona nothing: the connection is over. */
async function forgetCopies(copies: readonly Copy[], base: string, persona: string, options: SyncOverrides): Promise<void> {
  const closed = createClient({ base, persona, fetch: () => Promise.reject(new TypeError('Disconnected')) })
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
    personas.forEach(id => this.remember?.removeItem(leftKey(id)))
    const isOpen = (copy: Copy) => copy.parts.includes(part)
    await Promise.all([
      ...personas.map(id => forgetCopies(id === persona ? COPIES.filter(copy => !isOpen(copy)) : COPIES, base, id, this.options)),
      own.then(() => forgetCopies(COPIES.filter(isOpen), base, persona, this.options)),
    ])
    this.done()
  }

  /** Finishes a disconnect whose tab was closed before everything was gone. Folio opens nothing before this. */
  async finish(base: string): Promise<void> {
    const { personas, leaving } = this.read()
    if (leaving !== true) return
    await Promise.all(personas.map(id => forgetCopies(COPIES, base, id, this.options)))
    this.done()
  }

  private done(): void {
    this.remember?.removeItem(DEVICE_KEY)
  }

  private read(): Kept {
    try {
      const kept = JSON.parse(this.remember?.getItem(DEVICE_KEY) ?? '{}') as Partial<Kept> | null
      const personas = Array.isArray(kept?.personas) ? kept.personas.filter(id => typeof id === 'string') : []
      return { personas, ...(kept?.leaving === true ? { leaving: true } : {}) }
    }
    catch {
      return { personas: [] }
    }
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
