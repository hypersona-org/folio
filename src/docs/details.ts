/** What the metadata of a page says: its title and the records it mentions. */
export interface Details {
  title?: string
  mentions: string[]
  /** The page's cover: the IRI of a picture in the person's Hypersona, or of one of Folio's own covers. */
  cover?: string
  /** The page's icon: an emoji. */
  icon?: string
}

/**
 * The one sign a page shows as its icon. Folio stores one emoji, but another app, or the text of a page that someone
 * shares, can hold any words there, which would run over the title. What is stored stays as it is.
 */
export function shownIcon(stored: string | undefined): { icon?: string } {
  const [first] = new Intl.Segmenter().segment((stored ?? '').trim())
  return first === undefined ? {} : { icon: first.segment }
}

/** What a page is called while nobody gave it a title. */
export const NO_TITLE = 'New page'

/** The title a page shows: its stored title, else its first heading, else a placeholder. */
export function shownTitle(details: Details, markdown?: string): string {
  if (details.title) return details.title
  const heading = markdown?.match(/^#\s+(\S.*)$/m)?.[1]?.trim()
  return heading || NO_TITLE
}
