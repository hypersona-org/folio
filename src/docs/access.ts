import { DECK, DOCUMENT, IMAGE, PERSON, SUGGESTION, TODO } from './vocab'

// One purpose for every item: Hypersona refuses a request whose authorization details name more than one.
const purpose = 'Write your docs in your persona, show the changes your agents suggest, mention the people you keep, turn the to-dos you write into Folio Tasks to-dos, and link your to-dos and decks'

/**
 * What Folio Docs asks Hypersona for, one request per set of actions: its pages, the suggestions agents leave beside
 * them (read, reply, remove once you accept or reject), and only reading the people and pictures it shows and the decks
 * a page links to (THU-527). To-dos it reads, adds and changes: a to-do line the person types in a page becomes a Folio
 * Tasks to-do in the Inbox, and ticking, renaming or giving it a due date there changes that to-do (round v56). Docs
 * never deletes a to-do: removing the line only unlinks it. The `docs` entry of src/suite/parts.ts uses this, and the
 * consent screen offers each kind only its own actions (THU-510).
 */
export const docsAccess = [
  { datatypes: [DOCUMENT], actions: ['read', 'create', 'modify', 'delete'] as const, purpose },
  { datatypes: [SUGGESTION], actions: ['read', 'modify', 'delete'] as const, purpose },
  { datatypes: [PERSON, IMAGE], actions: ['read'] as const, purpose },
  { datatypes: [TODO], actions: ['read', 'create', 'modify'] as const, purpose },
  { datatypes: [DECK], actions: ['read'] as const, purpose },
].map(item => ({ ...item, actions: [...item.actions] }))
