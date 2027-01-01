<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { inParallel } from '@hypersona-org/sdk'
import type { MediaFile, MediaKind, MediaStore } from './media'
import { MEDIA_TYPES, kindOfMediaType, readableSize } from './media'
import { dataUrl } from './bytes'
import { withoutLocation } from './exif'
import { backdrop } from './scrim'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

// The add-media dialog of the approved frame (Folio v45, 386:116), shared by Slides and Docs: pick a file the person
// already keeps in Hypersona, upload one, or link to an address. A chosen file is linked, never copied.
export interface Chosen {
  /** The file's address in the persona's storage, or the address the person typed for a link. */
  iri: string
  kind: MediaKind | 'link'
  name: string
  alt: string
}

const props = withDefaults(defineProps<{
  /** The dialog's title, such as "Add to slide 2" or "Add to this page". */
  title: string
  /** The button's words, such as "Insert on slide 2". */
  insertLabel: string
  store: MediaStore
  /** Where an upload is stored: the container of the deck or page. Without it the dialog offers no upload. */
  uploadTo?: string
  /** The kinds of media the part was granted and offers. */
  kinds?: readonly MediaKind[]
  /** The kind to show first, from the button the person pressed. */
  start?: MediaKind
  /** The tab to open on: the phone's "Link or embed" row opens the link tab. */
  startTab?: 'hypersona' | 'upload' | 'link'
  /** What the page or deck does with the file, in the footer. */
  note?: string
  /** True when the part may only read the files: the alt text goes into the page, not into the file's metadata. */
  readOnly?: boolean
}>(), {
  kinds: () => ['image', 'video', 'file'] as const,
  start: undefined,
  startTab: 'hypersona',
  uploadTo: undefined,
  note: 'The deck links to the file in your Hypersona.',
  readOnly: false,
})

const emit = defineEmits<{ choose: [chosen: Chosen], close: [] }>()
const scrim = backdrop(() => emit('close'))

type Tab = 'hypersona' | 'upload' | 'link'
const tab = ref<Tab>(props.startTab)
const files = ref<MediaFile[]>([])
const loading = ref(true)
const failed = ref<string>()
const filter = ref<MediaKind | 'all'>(props.start ?? 'all')
const query = ref('')
const selected = ref<MediaFile>()
const alt = ref('')
const thumbs = ref(new Map<string, string>())
const sizes = ref(new Map<string, number>())
const link = ref('')
const uploading = ref(false)
const dialog = ref<HTMLElement>()

const LABELS: Record<MediaKind, { many: string, one: string, search: string }> = {
  image: { many: 'Images', one: 'Image', search: 'Search images' },
  video: { many: 'Videos', one: 'Video', search: 'Search videos' },
  file: { many: 'PDFs', one: 'PDF', search: 'Search PDFs' },
}

const count = (kind: MediaKind | 'all') => kind === 'all' ? files.value.length : files.value.filter(f => f.kind === kind).length
const shown = computed(() => {
  const q = query.value.trim().toLowerCase()
  return files.value.filter(f => (filter.value === 'all' || f.kind === filter.value) && (q === '' || f.name.toLowerCase().includes(q)))
})
const tabs = computed(() => ([['hypersona', 'From your Hypersona'], ['upload', 'Upload'], ['link', 'Link or embed']] as const)
  .filter(t => t[0] !== 'upload' || props.uploadTo !== undefined))
const placeholder = computed(() => filter.value === 'all' ? 'Search files' : LABELS[filter.value].search)
const accept = computed(() => props.kinds.flatMap(kind => MEDIA_TYPES[kind]).join(','))

async function load() {
  loading.value = true
  failed.value = undefined
  try {
    files.value = await props.store.list(props.kinds)
    selected.value = shown.value[0]
    // Thumbnails for pictures, a few at a time; each is fetched with the app's token.
    await inParallel(files.value.filter(f => f.kind === 'image').slice(0, 60), async (file) => {
      const blob = await props.store.bytes(file.iri).catch(() => undefined)
      if (blob === undefined) return
      const url = await dataUrl(blob)
      sizes.value = new Map(sizes.value).set(file.iri, blob.size)
      thumbs.value = new Map(thumbs.value).set(file.iri, url)
    })
  }
  catch {
    failed.value = 'Folio could not read your files just now. Try again in a moment.'
  }
  finally {
    loading.value = false
  }
}

watch(selected, (file) => {
  alt.value = file?.alt ?? ''
})

function kindLine(file: MediaFile): string {
  const subtype = file.mediaType.split('/')[1]?.split(';')[0]?.toUpperCase() ?? ''
  const size = sizes.value.get(file.iri)
  return [LABELS[file.kind].one, subtype === 'PDF' ? '' : subtype, size === undefined ? '' : readableSize(size)].filter(Boolean).join(', ')
}

function added(file: MediaFile): string {
  const when = file.modified === undefined ? undefined : new Date(file.modified)
  if (when === undefined || Number.isNaN(when.getTime())) return ''
  return when.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

async function insert() {
  if (tab.value === 'link') {
    const address = link.value.trim()
    if (!/^https:\/\/\S+$/.test(address)) return
    emit('choose', { iri: address, kind: 'link', name: address, alt: '' })
    return
  }
  const file = selected.value
  if (file === undefined) return
  if (!props.readOnly && file.kind === 'image' && alt.value.trim() !== (file.alt ?? '')) {
    // The alt text belongs to the picture, so every page that shows it reads the same words.
    await props.store.writeDetails(file.iri, { alt: alt.value }).catch(() => undefined)
  }
  emit('choose', { iri: file.iri, kind: file.kind, name: file.name, alt: alt.value.trim() })
}

async function upload(list: FileList | null) {
  const file = list?.[0]
  if (file === undefined || props.uploadTo === undefined) return
  const kind = kindOfMediaType(file.type)
  if (kind === undefined || !props.kinds.includes(kind)) {
    failed.value = `Folio can add ${props.kinds.map(k => LABELS[k].many.toLowerCase()).join(', ')} here, not this kind of file.`
    return
  }
  uploading.value = true
  failed.value = undefined
  try {
    // A picture is stored without where it was taken, the same as a photo from the camera.
    const chosen = kind === 'image' ? await withoutLocation(file) : file
    const stored = await props.store.upload(props.uploadTo, chosen, chosen.name)
    files.value = [stored, ...files.value]
    sizes.value = new Map(sizes.value).set(stored.iri, chosen.size)
    if (kind === 'image') {
      const url = await dataUrl(chosen)
      thumbs.value = new Map(thumbs.value).set(stored.iri, url)
    }
    selected.value = stored
    filter.value = kind
    tab.value = 'hypersona'
  }
  catch {
    failed.value = 'Saving the file did not work. Nothing was added; try again.'
  }
  finally {
    uploading.value = false
  }
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  dialog.value?.focus()
  void load()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="media-scrim" @pointerdown="scrim.onPointerdown" @click="scrim.onClick">
    <div ref="dialog" class="dialog" role="dialog" aria-modal="true" aria-labelledby="add-media-title" tabindex="-1">
      <header class="head">
        <h2 id="add-media-title">
          {{ title }}
        </h2>
        <span class="grow" />
        <Button variant="outline" size="xs" class="esc" aria-label="Close" @click="emit('close')">
          Esc
        </Button>
      </header>
      <Tabs v-model="tab" class="media-tabs">
        <TabsList variant="line" class="h-auto gap-[22px] p-0">
          <TabsTrigger v-for="t in tabs" :key="t[0]" :value="t[0]" class="tab">
            {{ t[1] }}
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div v-if="tab === 'hypersona'" class="body">
        <nav class="kinds" aria-label="Kinds of file">
          <button type="button" class="kind" :class="{ on: filter === 'all' }" @click="filter = 'all'">
            <span>All files</span><span class="n">{{ count('all') }}</span>
          </button>
          <button v-for="k in kinds" :key="k" type="button" class="kind" :class="{ on: filter === k }" @click="filter = k">
            <span>{{ LABELS[k].many }}</span><span class="n">{{ count(k) }}</span>
          </button>
        </nav>
        <div class="grid-side">
          <Input v-model="query" class="search" type="search" :placeholder="placeholder" :aria-label="placeholder" />
          <p v-if="loading && files.length === 0" class="media-empty">
            Reading your files…
          </p>
          <p v-else-if="shown.length === 0" class="media-empty">
            {{ files.length === 0 ? uploadTo === undefined ? 'No files in your Hypersona yet.' : 'No files yet. Upload one to use it here.' : 'Nothing matches.' }}
          </p>
          <ul v-else class="grid">
            <li v-for="file in shown" :key="file.iri">
              <button type="button" class="cell" :class="{ on: selected?.iri === file.iri }" :aria-pressed="selected?.iri === file.iri" @click="selected = file">
                <img v-if="thumbs.get(file.iri)" class="picture" :src="thumbs.get(file.iri)" alt="">
                <span v-else class="picture" :class="`blank-${file.kind}`">{{ file.kind === 'image' ? '' : LABELS[file.kind].one }}</span>
                <span class="cell-name">{{ file.name }}</span>
              </button>
            </li>
          </ul>
        </div>
        <section class="viewer" aria-label="Selected file">
          <template v-if="selected">
            <img v-if="thumbs.get(selected.iri)" class="media-preview" :src="thumbs.get(selected.iri)" :alt="alt">
            <span v-else class="media-preview" :class="`blank-${selected.kind}`">{{ LABELS[selected.kind].one }}</span>
            <h3>{{ selected.name }}</h3>
            <dl>
              <div><dt>Kind</dt><dd>{{ kindLine(selected) }}</dd></div>
              <div v-if="added(selected)">
                <dt>Changed</dt><dd>{{ added(selected) }}</dd>
              </div>
            </dl>
            <template v-if="selected.kind === 'image'">
              <label for="alt-text" class="alt-label">Alt text</label>
              <Input id="alt-text" v-model="alt" class="alt" type="text" placeholder="What the picture shows" />
            </template>
          </template>
        </section>
      </div>

      <div v-else-if="tab === 'upload'" class="body single">
        <label class="drop" :class="{ busy: uploading }">
          <input type="file" :accept="accept" class="file-input" :disabled="uploading" @change="upload(($event.target as HTMLInputElement).files)">
          <span class="drop-main">{{ uploading ? 'Saving…' : 'Choose a file to add' }}</span>
          <span class="drop-sub">It’s kept in your Hypersona, next to this deck.</span>
        </label>
      </div>

      <div v-else class="body single">
        <label class="alt-label" for="link-address">Address</label>
        <Input id="link-address" v-model="link" class="alt wide" type="url" placeholder="https://" />
        <p class="drop-sub">
          Folio shows it as a link and does not load the other site.
        </p>
      </div>

      <p v-if="failed" class="failed" role="alert">
        {{ failed }}
      </p>
      <footer class="foot">
        <p>{{ note }}</p>
        <span class="grow" />
        <Button variant="outline" class="cancel" @click="emit('close')">
          Cancel
        </Button>
        <Button class="insert" :disabled="tab === 'upload' || (tab === 'hypersona' && !selected) || (tab === 'link' && !/^https:\/\/\S+$/.test(link.trim()))" @click="insert">
          {{ insertLabel }}
        </Button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.media-scrim {
  /* The Folio type, for a part that does not set it around the dialog. */
  --folio-sans: 'Inter Variable', Inter, system-ui, sans-serif;
  --folio-display: 'Bricolage Grotesque Variable', 'Bricolage Grotesque', var(--folio-sans);
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: var(--f2-veil);
}

.dialog {
  width: 880px;
  max-width: 100%;
  max-height: calc(100vh - 32px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 18px;
  background: var(--f2-card);
  box-shadow: var(--f2-raise);
  color: var(--f2-text);
  font-family: var(--folio-sans);
  outline: none;
}

.head {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px 24px 0;
}

h2 {
  margin: 0;
  font: 700 22px/26px var(--folio-display);
}

.grow {
  flex: 1;
}

.esc {
  font: 500 12px/15px var(--folio-sans);
  color: var(--f2-faint);
}

.media-tabs {
  padding: 14px 24px 0;
  border-bottom: 1px solid var(--f2-line);
}

.tab {
  flex: none;
  padding: 0 0 8px;
  border-radius: 0;
  color: var(--f2-muted);
}

.tab[data-state='active'] {
  box-shadow: inset 0 -2px 0 var(--f2-text);
  font-weight: 600;
  color: var(--f2-text);
}

.tab::after {
  display: none;
}

.body {
  display: flex;
  min-height: 372px;
  overflow: hidden;
}

.body.single {
  flex-direction: column;
  gap: 10px;
  padding: 24px;
  min-height: 200px;
}

.kinds {
  width: 170px;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 16px;
  background: var(--f2-side);
}

.kind {
  display: flex;
  justify-content: space-between;
  padding: 7px 10px;
  border-radius: 8px;
  font: 500 13px/16px var(--folio-sans);
  text-align: left;
}

.kind.on {
  background: var(--f2-hover);
  font-weight: 600;
}

.n {
  font: 400 12px/15px var(--folio-sans);
  color: var(--f2-faint);
}

.grid-side {
  width: 420px;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  overflow-y: auto;
}

.search {
  width: 100%;
  padding: 8px 12px;
  border: 0;
  border-radius: 8px;
  background: var(--f2-hover);
  font: 400 13px/16px var(--folio-sans);
}

.search::placeholder {
  color: var(--f2-faint);
}

.grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(3, 122px);
  gap: 10px;
}

.cell {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 122px;
  text-align: left;
}

.picture {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 122px;
  height: 92px;
  border-radius: 8px;
  object-fit: cover;
  background: var(--f2-hover);
  font: 600 12px/15px var(--folio-sans);
  color: var(--f2-muted);
}

.cell.on .picture {
  outline: 2px solid var(--f2-agent);
  outline-offset: -2px;
}

.cell-name {
  font: 500 11px/13px var(--folio-sans);
  color: var(--f2-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cell.on .cell-name {
  color: var(--f2-text);
}

.blank-video {
  background: var(--f2-blue-bg);
  color: var(--f2-agent);
}

.blank-file {
  background: var(--f2-red-bg);
  color: var(--f2-red-text);
}

.media-empty {
  margin: 8px 0;
  font: 400 13px/18px var(--folio-sans);
  color: var(--f2-muted);
}

.viewer {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  border-left: 1px solid var(--f2-line);
  overflow-y: auto;
}

.media-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  aspect-ratio: 258 / 170;
  border-radius: 8px;
  object-fit: cover;
  background: var(--f2-hover);
}

h3 {
  margin: 0;
  font: 600 14px/17px var(--folio-sans);
  word-break: break-word;
}

dl {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

dl div {
  display: flex;
  gap: 8px;
  font-size: 12px;
  line-height: 15px;
}

dt {
  width: 76px;
  flex: none;
  font-weight: 500;
  color: var(--f2-faint);
}

dd {
  margin: 0;
}

.alt-label {
  font: 500 12px/15px var(--folio-sans);
  color: var(--f2-faint);
}

.alt {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--f2-line);
  border-radius: 8px;
  font: 400 12px/15px var(--folio-sans);
}

.alt.wide {
  max-width: 560px;
  font-size: 13px;
}

.drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 180px;
  border: 1.5px dashed var(--f2-line-strong);
  border-radius: 12px;
  background: var(--f2-side);
  cursor: pointer;
}

.drop.busy {
  cursor: progress;
}

.file-input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.drop:focus-within {
  outline: 2px solid var(--f2-agent);
}

.drop-main {
  font: 600 13px/16px var(--folio-sans);
}

.drop-sub {
  margin: 0;
  font: 400 12px/17px var(--folio-sans);
  color: var(--f2-muted);
}

.failed {
  margin: 0;
  padding: 8px 24px;
  font: 400 12px/17px var(--folio-sans);
  color: var(--f2-red-text);
}

.foot {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 24px 16px;
  border-top: 1px solid var(--f2-line);
}

.foot p {
  margin: 0;
  max-width: 470px;
  font: 400 12px/17px var(--folio-sans);
  color: var(--f2-muted);
}

.insert {
  font-weight: 600;
}

@media (max-width: 720px) {
  /* Safari on iPhone zooms the page into a field whose text is smaller than 16 px, and leaves it zoomed. */
  .search,
  .alt {
    font-size: 16px;
  }

  .media-tabs {
    overflow-x: auto;
  }

  .body {
    flex-direction: column;
    overflow-y: auto;
  }

  .kinds {
    width: auto;
    flex-direction: row;
    overflow-x: auto;
  }

  .grid-side {
    width: auto;
  }

  .grid {
    grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  }

  .cell,
  .picture {
    width: 100%;
  }

  .viewer {
    border-left: 0;
    border-top: 1px solid var(--f2-line);
  }

  .foot {
    flex-wrap: wrap;
  }
}
</style>
