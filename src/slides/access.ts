import { DOCS, IMAGE, KINDS } from '@/suite/media'

/** The folder at the storage root that Slides keeps decks in. */
export const DECK_FOLDER = 'Slides'

export const SUGGESTION_KIND = `${DOCS}Suggestion`

const purpose = 'Keep your slide decks and the pictures, videos and PDFs on them in your persona, and show the changes your agents suggest'

/**
 * What Folio Slides asks Hypersona for, one request per set of actions (THU-510): its own kinds and nothing wider. A
 * grant on Deck reaches no other Markdown file, and the media kinds reach no other picture, video or PDF. Suggestions
 * agents leave are only read, to show them, and removed once the person accepts or rejects them. Every other picture
 * (the files package's Image kind, as Docs asks) is only read, so the Image tab lists all the person's pictures, not
 * only those Slides stored.
 */
export const SLIDES_ACCESS = [
  { datatypes: [KINDS.deck, KINDS.image, KINDS.video, KINDS.file], actions: ['read', 'create', 'modify', 'delete'] as const, purpose },
  { datatypes: [SUGGESTION_KIND], actions: ['read', 'delete'] as const, purpose },
  { datatypes: [IMAGE], actions: ['read'] as const, purpose },
].map(item => ({ ...item, actions: [...item.actions] }))
