import { COVERS, coverIri, ownCover } from '@/docs/covers'

/**
 * The cover and icon of a list on the board. Both follow from the list's name, so a list looks the same on every
 * device and offline with nothing stored. Hypersona lets an app write only a title on a folder, and a list is a
 * folder, so there is no place yet to keep a cover or an icon a person picks.
 */
export interface Look {
  icon: string
  /** The address of this site's copy of one of Folio's covers. */
  cover: string
}

/** What a word in a list's name shows: the theme highest in this list decides, so home, the broadest, comes last. Words are in the singular. */
const THEMES: { icon: string, cover: string, words: string }[] = [
  { icon: '🌱', cover: 'garden', words: 'garden allotment plant seed yard' },
  { icon: '🔨', cover: 'sand', words: 'renovation repair diy workshop' },
  { icon: '⛵', cover: 'sea', words: 'sea sailing boat beach' },
  { icon: '🧳', cover: 'sea', words: 'travel trip holiday vacation packing journey' },
  { icon: '🛒', cover: 'moss', words: 'shopping grocery groceries supermarket' },
  { icon: '🍳', cover: 'sand', words: 'cooking recipe meal dinner food kitchen' },
  { icon: '💼', cover: 'ink', words: 'work office job client meeting' },
  { icon: '💰', cover: 'moss', words: 'money budget tax taxes finance bill' },
  { icon: '📚', cover: 'dusk', words: 'book reading library' },
  { icon: '🎓', cover: 'ink', words: 'school study course university exam homework' },
  { icon: '🏃', cover: 'moss', words: 'sport fitness running gym training' },
  { icon: '🩺', cover: 'sea', words: 'health doctor dentist' },
  { icon: '👪', cover: 'dusk', words: 'family kid children parent' },
  { icon: '🐾', cover: 'garden', words: 'pet dog cat' },
  { icon: '🎁', cover: 'dusk', words: 'gift present christmas wishlist' },
  { icon: '🎉', cover: 'dusk', words: 'party birthday wedding event' },
  { icon: '🎬', cover: 'ink', words: 'film movie series watch' },
  { icon: '🎵', cover: 'dusk', words: 'music concert song' },
  { icon: '🎨', cover: 'sand', words: 'art craft design paint' },
  { icon: '🚗', cover: 'ink', words: 'car bike garage' },
  { icon: '🚀', cover: 'dusk', words: 'project launch startup' },
  { icon: '💡', cover: 'sand', words: 'idea someday' },
  { icon: '🏠', cover: 'sand', words: 'home house household flat apartment chore cleaning' },
]

const BY_WORD = new Map(THEMES.flatMap(theme => theme.words.split(' ').map(word => [word, theme] as const)))

/** For a name that says nothing about its subject: icons that fit any list. */
const PLAIN = ['📌', '📋', '🗂️', '📎', '🧭', '🔖', '🗒️']

/** The look of the list with this name. */
export function lookOf(title: string): Look {
  const name = title.trim().toLowerCase()
  const found = new Set(name.split(/[^\p{L}]+/u).map(word => BY_WORD.get(word) ?? BY_WORD.get(word.replace(/s$/, ''))))
  const theme = THEMES.find(each => found.has(each))
  const number = numberOf(name)
  const cover = theme?.cover ?? COVERS[number % COVERS.length]!.id
  return { icon: theme?.icon ?? PLAIN[number % PLAIN.length]!, cover: ownCover(coverIri(cover))! }
}

/** The same number for the same name, everywhere (FNV-1a, with its high bits folded in). */
function numberOf(name: string): number {
  let hash = 0x811c9dc5
  for (const char of name) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193)
  return (hash ^ (hash >>> 16)) >>> 0
}
