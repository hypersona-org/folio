import type { FolioPartId } from '@/suite/parts'
import docsShot from './docs.webp'
import slidesShot from './slides.webp'
import tasksShot from './tasks.webp'

/** The parts with a page of their own before Connect. Memories has none drawn, so Folio's home shows there. */
export type IntroducedPart = Exclude<FolioPartId, 'memories'>

/**
 * What each part says before Connect, from the approved signed-out frames (round v51: Tasks 457:8658, Docs 457:9171,
 * Slides 457:10015, Chronicle 458:8770; phone 458:9615 and on). Pictures and rows here are a picture of the app,
 * stored nowhere.
 */
export interface SignedOutCopy {
  kicker: string
  /** The headline is `{lead} you own.`, the last two words under a highlighter. */
  lead: string
  body: string
  /** A screenshot of the built app, shown in the window on a wide screen. */
  shot: string
  /** What the consent card in the picture lists: the kinds Folio asks for (folioAccess in src/suite/parts.ts), with their actions. */
  rows: { kind: string, actions: string, on: boolean }[]
  note: string
  steps: [string, string][]
}

const connect = (name: string): [string, string] => ['Connect', `Sign in on Hypersona. ${name} never sees how you sign in.`]

/** One consent covers all of Folio, so every part's picture shows the same card. */
const ROWS: SignedOutCopy['rows'] = [
  { kind: 'To-dos', actions: 'See, add, change and delete', on: true },
  { kind: 'Docs', actions: 'See, add, change and delete', on: true },
  { kind: 'Slides and their media', actions: 'See, add, change and delete', on: true },
  { kind: 'Suggestions', actions: 'See, change and delete', on: true },
  { kind: 'People', actions: 'See only', on: true },
  { kind: 'Memories', actions: 'See, add, change and delete', on: true },
]

const CHOOSE: [string, string] = ['Choose what it sees', 'Hypersona shows what Folio asks for: your to-dos, docs and slides with their media, the suggestions on them, your memories, and to see your people. One yes covers all of Folio.']

export const SIGNED_OUT: Record<IntroducedPart, SignedOutCopy> = {
  tasks: {
    kicker: 'Claude can work on your board too',
    lead: 'Your to-dos, on a board',
    body: 'Folio Tasks keeps your lists and boards in your own Hypersona persona. If you allow it, Claude can plan and tick to-dos off on the same board.',
    shot: tasksShot,
    rows: ROWS,
    note: 'Claude added "Order seed potatoes" to Garden tasks',
    steps: [
      connect('Folio'),
      CHOOSE,
      ['Work with your assistant', 'You and Claude share the same board. Every change shows in your Hypersona activity.'],
    ],
  },
  docs: {
    kicker: 'Claude suggests, you accept',
    lead: 'Your writing, in a place',
    body: 'Folio Docs keeps your pages in your own Hypersona persona. Claude suggests edits as tracked changes, and nothing changes until you accept it.',
    shot: docsShot,
    rows: ROWS,
    note: 'Claude suggested 2 changes in "Garden plan for spring"',
    steps: [
      connect('Folio'),
      CHOOSE,
      ['Work with your assistant', 'Claude suggests, you accept or reject. Every change shows in your Hypersona activity.'],
    ],
  },
  slides: {
    kicker: 'Claude drafts the next slide, you decide',
    lead: 'Your decks, in a place',
    body: 'Folio Slides keeps your decks in your own Hypersona persona. Write in Markdown, add photos from your persona, and let Claude draft the next slide.',
    shot: slidesShot,
    rows: ROWS,
    note: 'Claude suggested 2 changes in "Allotment season 2027"',
    steps: [
      connect('Folio'),
      CHOOSE,
      ['Work with your assistant', 'You and Claude share the same deck. Every change shows in your Hypersona activity.'],
    ],
  },
}

/** Folio's home before Connect: one page for all its parts, each shown below the picture with its own words. */
export const HOME: SignedOutCopy = {
  kicker: 'Tasks, docs and slides, with Claude beside you',
  lead: 'Your work, in a place',
  body: 'Folio keeps your to-dos, docs and slide decks in your own Hypersona persona. If you allow it, Claude can plan on your board, suggest edits to your pages and draft your next slide.',
  shot: tasksShot,
  rows: ROWS,
  note: 'Claude added "Order seed potatoes" to Garden tasks',
  steps: [
    connect('Folio'),
    CHOOSE,
    ['Work with your assistant', 'You and Claude share the same board, pages and decks. Every change shows in your Hypersona activity.'],
  ],
}
