/** What the metadata of a page says: its title and the records it mentions. */
export interface Details {
  title?: string
  mentions: string[]
  /** The page's cover: the IRI of a picture in the person's Hypersona, or of one of Folio's own covers. */
  cover?: string
  /** The page's icon: an emoji. */
  icon?: string
}

/** What a page is called while nobody gave it a title. */
export const NO_TITLE = 'New page'

/** The title a page shows: its stored title, else its first heading, else a placeholder. */
export function shownTitle(details: Details, markdown?: string): string {
  if (details.title) return details.title
  const heading = markdown?.match(/^#\s+(\S.*)$/m)?.[1]?.trim()
  return heading || NO_TITLE
}
