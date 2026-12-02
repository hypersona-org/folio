/** What the metadata of a page says: its title and the records it mentions. */
export interface Details {
  title?: string
  mentions: string[]
}

/** The title a page shows: its stored title, else its first heading, else a placeholder. */
export function shownTitle(details: Details, markdown?: string): string {
  if (details.title) return details.title
  const heading = markdown?.match(/^#\s+(.+)$/m)?.[1]?.trim()
  return heading || 'Untitled'
}
