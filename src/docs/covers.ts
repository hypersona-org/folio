import { computed, ref, watch } from 'vue'
import { night } from '@/suite/night'

/**
 * Folio's own covers (round v126). A page stores a cover by IRI in `schema:image`, so another app can show it too:
 * Folio's covers are stored by their public address on folio.hypersona.org, and shown from this site's own copy.
 * By night each has a drawing of its own beside it, `<id>-night.svg` (round v326); what a page stores stays the same.
 */
export const COVERS_BASE = 'https://folio.hypersona.org/covers/'

/** The two drawn ones are tall: a page shows more of them, from the ground up (round v326). */
export const COVERS: { id: string, name: string, tall?: true }[] = [
  { id: 'garden', name: 'Garden' },
  { id: 'sea', name: 'Sea' },
  { id: 'moss', name: 'Moss' },
  { id: 'sand', name: 'Sand' },
  { id: 'ink', name: 'Ink' },
  { id: 'dusk', name: 'Dusk' },
  { id: 'lisbon', name: 'Lisbon', tall: true },
  { id: 'studio', name: 'Studio', tall: true },
]

export function coverIri(id: string): string {
  return `${COVERS_BASE}${id}.svg`
}

function folioCover(iri: string) {
  if (!iri.startsWith(COVERS_BASE)) return undefined
  const id = iri.slice(COVERS_BASE.length).replace(/\.svg$/, '')
  return COVERS.find(cover => cover.id === id)
}

const copy = (id: string, dark: boolean) => `${import.meta.env.BASE_URL}covers/${id}${dark ? '-night' : ''}.svg`

/** This site's copy of one of Folio's covers, for the light or the dark that Folio is in now. Undefined for any other picture. */
export function ownCover(iri: string): string | undefined {
  const own = folioCover(iri)
  return own && copy(own.id, night.value)
}

/**
 * The cover at the top of a page. Any picture that is not one of Folio's own comes through `load`, and stands there only
 * while it is the cover: until another page's own picture has come there is none, and one that comes late is dropped.
 */
export function pageCover(iri: () => string | undefined, load: (iri: string) => Promise<string | undefined>) {
  const own = computed(() => folioCover(iri() ?? ''))
  const loaded = ref<string>()
  watch(iri, async (cover) => {
    loaded.value = undefined
    if (cover === undefined || own.value) return
    const picture = await load(cover)
    if (cover === iri()) loaded.value = picture
  }, { immediate: true })
  return {
    src: computed(() => own.value ? copy(own.value.id, night.value) : loaded.value),
    /** The drawing by day, for paper, while the screen shows the one by night. */
    paper: computed(() => own.value && night.value ? copy(own.value.id, false) : undefined),
    tall: computed(() => own.value?.tall === true),
  }
}
