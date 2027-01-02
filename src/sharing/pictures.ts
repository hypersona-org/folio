import { parseDeck } from '@/slides/deck'

/**
 * The pictures and videos a deck shows, each once. Files it only links to are left out: a shared deck does not offer them,
 * and reading one would download it whole.
 */
export function linkedPictures(markdown: string): { iri: string, kind: 'image' | 'video' }[] {
  const found = new Map<string, 'image' | 'video'>()
  for (const slide of parseDeck(markdown).slides) {
    for (const iri of slide.media) {
      const at = slide.text.indexOf(`](${iri}`)
      const start = at < 0 ? -1 : slide.text.lastIndexOf('[', at)
      if (start < 1 || slide.text[start - 1] !== '!') continue
      found.set(iri, /^video\b/i.test(slide.text.slice(start + 1, at)) ? 'video' : 'image')
    }
  }
  return [...found].map(([iri, kind]) => ({ iri, kind }))
}
