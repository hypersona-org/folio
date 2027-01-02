import { night } from '@/suite/night'

/**
 * Folio's own covers (round v126). A page stores a cover by IRI in `schema:image`, so another app can show it too:
 * Folio's covers are stored by their public address on folio.hypersona.org, and shown from this site's own copy.
 * By night each has a drawing of its own beside it, `<id>-night.svg` (round v326); what a page stores stays the same.
 */
export const COVERS_BASE = 'https://folio.hypersona.org/covers/'

export const COVERS: { id: string, name: string }[] = [
  { id: 'garden', name: 'Garden' },
  { id: 'sea', name: 'Sea' },
  { id: 'moss', name: 'Moss' },
  { id: 'sand', name: 'Sand' },
  { id: 'ink', name: 'Ink' },
  { id: 'dusk', name: 'Dusk' },
  { id: 'lisbon', name: 'Lisbon' },
  { id: 'studio', name: 'Studio' },
]

export function coverIri(id: string): string {
  return `${COVERS_BASE}${id}.svg`
}

/** This site's copy of one of Folio's covers, for the light or the dark that Folio is in now. Undefined for any other picture. */
export function ownCover(iri: string): string | undefined {
  if (!iri.startsWith(COVERS_BASE)) return undefined
  const id = iri.slice(COVERS_BASE.length).replace(/\.svg$/, '')
  return COVERS.some(cover => cover.id === id) ? `${import.meta.env.BASE_URL}covers/${id}${night.value ? '-night' : ''}.svg` : undefined
}
