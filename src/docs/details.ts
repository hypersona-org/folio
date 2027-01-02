/** What the metadata of a page says: its title and the records it mentions. */
export interface Details {
  title?: string
  mentions: string[]
  /** The page's cover: the IRI of a picture in the person's Hypersona, or of one of Folio's own covers. */
  cover?: string
  /** The page's icon: an emoji. */
  icon?: string
}

/** An emoji that exists, as one sign. A browser that does not know the list (before 2024) goes without. */
const EMOJI = (() => {
  try {
    return new RegExp(String.raw`^\p{RGI_Emoji}$`, 'v')
  }
  catch {
    return undefined
  }
})()

/**
 * The one sign a page shows as its icon. Folio stores one emoji, but another app, or the text of a page that someone
 * shares, can hold any words there, which would run over the title. Signs can also be joined into one that no picture
 * exists of, which shows as all of them: then it is the first. What is stored stays as it is.
 */
export function shownIcon(stored: string | undefined): { icon?: string } {
  const [first] = new Intl.Segmenter().segment((stored ?? '').trim())
  if (first === undefined) return {}
  return { icon: EMOJI?.test(first.segment) === false ? [...first.segment][0]! : first.segment }
}

/** What a page is called while nobody gave it a title. */
export const NO_TITLE = 'New page'

/** The title a page shows: its stored title, else its first heading, else a placeholder. */
export function shownTitle(details: Details, markdown?: string): string {
  if (details.title) return details.title
  const heading = markdown?.match(/^#\s+(\S.*)$/m)?.[1]?.trim()
  return heading || NO_TITLE
}
