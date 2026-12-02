/**
 * The legal document an address asks for: "terms" for /legal/terms, "" for /legal, and undefined for every other
 * address. Kept apart from the documents themselves, so the app reads it at start without loading them.
 */
export function legalName(pathname: string): string | undefined {
  const match = /^\/legal(?:\/([a-z-]*))?\/?$/.exec(pathname)
  return match ? match[1] ?? '' : undefined
}
