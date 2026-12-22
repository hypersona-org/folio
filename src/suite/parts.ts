import type { AccessRequest } from '@hypersona-org/sdk'
import { statusShape } from '@/generated/status'
import { todoShape } from '@/generated/todo'
import { docsAccess } from '@/docs/access'
import { MEMORY } from '@/memories/memory'
import { SLIDES_ACCESS } from '@/slides/access'

/**
 * The apps of the suite. Folio is one app at one address with one client and one consent: Tasks at `/tasks`, Docs
 * at `/docs`, Slides at `/slides` and Memories at `/memories`; `/` is Folio's home. Chronicle is an app of its own at its own address
 * (hypersona-org/chronicle); it is listed here so the pages can link to it.
 */
export type PartId = 'tasks' | 'docs' | 'slides' | 'memories' | 'chronicle'

export const PART_IDS: readonly PartId[] = ['tasks', 'docs', 'slides', 'memories', 'chronicle']

export interface Part {
  /** The name the person sees, also the client's name on the consent screen. */
  name: string
  /** Folio parts share the Folio sidebar and switcher. Chronicle has its own look. */
  folio: boolean
  /** What the part needs from Hypersona. Folio asks for all its parts at once, except Memories (folioAccess, memoriesAccess). Each part edits only its own entry. */
  access: AccessRequest[]
  /**
   * The part's page colour. It is the browser's theme colour and the manifest's, and it matches the page background,
   * which shows when the page scrolls past its ends (`html` in style.css and chronicle.css).
   */
  background: string
}

export const PARTS: Record<PartId, Part> = {
  tasks: {
    name: 'Folio Tasks',
    folio: true,
    background: '#ffffff',
    access: [{
      datatypes: [todoShape.iri, statusShape.iri],
      actions: ['read', 'create', 'modify', 'delete'],
    }],
  },
  docs: {
    name: 'Folio Docs',
    folio: true,
    background: '#ffffff',
    access: docsAccess,
  },
  slides: {
    name: 'Folio Slides',
    folio: true,
    background: '#ffffff',
    access: SLIDES_ACCESS,
  },
  memories: {
    name: 'Folio Memories',
    folio: true,
    background: '#ffffff',
    // Memories are sensitive, and an approval page takes all it asks for or nothing: so Connect leaves them out, and the
    // Memories page asks for them alone (memoriesAccess). Nobody has to give them to use the rest of Folio.
    access: [{ datatypes: [MEMORY], actions: ['read', 'create', 'modify', 'delete'] }],
  },
  chronicle: {
    name: 'Chronicle',
    folio: false,
    background: '#fbf7f2',
    // Chronicle asks for its own kinds in its own app.
    access: [],
  },
}

export function isPartId(value: unknown): value is PartId {
  return typeof value === 'string' && (PART_IDS as readonly string[]).includes(value)
}

/** The parts this app serves, and the path each opens at. */
export const FOLIO_PARTS = ['tasks', 'docs', 'slides', 'memories'] as const satisfies readonly PartId[]
export type FolioPartId = typeof FOLIO_PARTS[number]

export const PATHS: Record<FolioPartId, string> = { tasks: '/tasks', docs: '/docs', slides: '/slides', memories: '/memories' }

/**
 * What an address opens: `/tasks`, `/docs`, `/slides` and `/memories` and below are those parts. Every other address is Folio's
 * home: the landing page before Connect, and after it the part the person used last (lastPart).
 */
export function partOf(pathname: string): FolioPartId | 'home' {
  for (const id of FOLIO_PARTS) {
    if (new RegExp(`^${PATHS[id]}(/|$)`).test(pathname)) return id
  }
  return 'home'
}

/** Where the part the person used last is kept, on this device only. */
const LAST_KEY = 'folio.last'

/** The part the person used last on this device, or Tasks. */
export function lastPart(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): FolioPartId {
  try {
    const kept = storage?.getItem(LAST_KEY)
    return isFolioPart(kept) ? kept : 'tasks'
  }
  catch {
    return 'tasks'
  }
}

export function keepLastPart(id: FolioPartId, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()): void {
  try {
    storage?.setItem(LAST_KEY, id)
  }
  catch {
    // Storage is full or closed: home opens Tasks next time.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return globalThis.localStorage
  }
  catch {
    return undefined
  }
}

export function isFolioPart(value: unknown): value is FolioPartId {
  return typeof value === 'string' && (FOLIO_PARTS as readonly string[]).includes(value)
}

/** Why Folio asks, on the consent screen. Hypersona refuses a request whose authorization details name more than one purpose. */
export const FOLIO_PURPOSE = 'Keep your to-dos, docs and slide decks, with their pictures and files, in your persona, mention the people you keep, and show the changes your agents suggest'

/** Why Folio asks to see memories, on the approval page that asks for them alone. */
export const MEMORIES_PURPOSE = 'Show what your assistants remember about you, and let you correct it'

type Action = AccessRequest['actions'][number]
const ORDER: readonly Action[] = ['read', 'create', 'modify', 'delete', 'discover']

/**
 * What Folio asks for on Connect: every kind its parts use, once, with every action any part needs on it. One consent
 * covers all of Folio but Memories. Kinds that need the same actions share one entry.
 */
export function folioAccess(): AccessRequest[] {
  const actions = new Map<string, Set<Action>>()
  for (const id of FOLIO_PARTS.filter(part => part !== 'memories')) {
    for (const ask of PARTS[id].access) {
      for (const kind of ask.datatypes) {
        const kept = actions.get(kind) ?? new Set<Action>()
        ask.actions.forEach(action => kept.add(action))
        actions.set(kind, kept)
      }
    }
  }
  const grouped = new Map<string, string[]>()
  for (const [kind, set] of actions) {
    const key = ORDER.filter(action => set.has(action)).join(' ')
    grouped.set(key, [...(grouped.get(key) ?? []), kind])
  }
  return [...grouped].map(([key, datatypes]) => ({ datatypes, actions: key.split(' ') as Action[], purpose: FOLIO_PURPOSE }))
}

/** What the Memories page asks for, when the person lets Folio show them. Hypersona adds it to what Folio may do already. */
export function memoriesAccess(): AccessRequest[] {
  return PARTS.memories.access.map(ask => ({ ...ask, purpose: MEMORIES_PURPOSE }))
}
