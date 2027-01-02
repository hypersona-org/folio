<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Button } from '@/components/ui/button'
import Icon from '@/components/Icon.vue'
import { useSuite } from '@/suite/suite'
import type { Folder, Page } from './pages'
import { isBlank } from './pages'
import { fits, keepFolded, readFolded, treeOf } from './tree'

// The person's pages in the sidebar, with their own icons: in the folders they are in, and a page in another page under
// that one (round v326). In Docs a press opens the page and a page can be dragged into another; elsewhere each page is a
// link to it.
const props = defineProps<{
  folders: readonly Folder[]
  pages: readonly Page[]
  /** What `Page.folder` holds for a page in no folder. */
  home: string
  /** The key of the open page. */
  current?: string
  /** The address of a page, where the list stands outside Docs. */
  link?: (page: Page) => string
}>()
const emit = defineEmits<{ 'open': [page: Page], 'add': [folder: string], 'add-in': [page: Page], 'put': [page: Page, into: Page | undefined] }>()

const suite = useSuite()
const nameOf = (page: Page) => page.resource ?? page.key
const tree = computed(() => treeOf(props.pages))

/** The pages whose own pages do not show. All of them show until the person folds one. */
const folded = ref(readFolded(suite.persona.id))
function fold(page: Page, away: boolean) {
  const next = new Set(folded.value)
  if (away) next.add(nameOf(page))
  else next.delete(nameOf(page))
  folded.value = next
  keepFolded(suite.persona.id, next)
}
// The open page always shows in the list.
watch(() => props.current, (current) => {
  const open = props.pages.find(page => page.key === current)
  for (const up of open === undefined ? [] : tree.value.path(open)) if (folded.value.has(nameOf(up))) fold(up, false)
}, { immediate: true })

interface Row { page: Page, level: number, has: boolean, folded: boolean }
function rowsOf(pages: readonly Page[], level: number): Row[] {
  return pages.flatMap((page) => {
    const own = tree.value.within(page)
    const away = folded.value.has(nameOf(page))
    return [{ page, level, has: own.length > 0, folded: away }, ...(away ? [] : rowsOf(own, level + 1))]
  })
}
const tops = (folder: string | undefined) => props.pages.filter(page => page.folder === folder && tree.value.above(page) === undefined)
const groups = computed(() => [
  ...props.folders.map(folder => ({ key: folder.container, folder, rows: rowsOf(tops(folder.container), 1) })),
  { key: props.home, folder: undefined, rows: rowsOf(tops(props.home), 0) },
  { key: 'elsewhere', folder: undefined, rows: rowsOf(tops(undefined), 0) },
].filter(group => group.folder !== undefined || group.rows.length > 0))

/** The page that is dragged, and the one it would go into. */
const dragged = ref<Page>()
const target = ref<string>()
/** Dropped on the page it is in, it goes out of it. */
const takes = (into: Page) => dragged.value !== undefined && !isBlank(into) && fits(tree.value, dragged.value, into)

function lift(page: Page, event: DragEvent) {
  dragged.value = page
  // A type of its own: as text the name would land in the open page when it is dropped there.
  event.dataTransfer?.setData('application/x-folio-page', nameOf(page))
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}
function over(into: Page, event: DragEvent) {
  if (!takes(into)) return
  event.preventDefault()
  target.value = into.key
}
function drop(into: Page, event: DragEvent) {
  if (!takes(into)) return
  event.preventDefault()
  const page = dragged.value!
  emit('put', page, tree.value.above(page)?.key === into.key ? undefined : into)
  fold(into, false)
  lay()
}
function lay() {
  dragged.value = undefined
  target.value = undefined
}
</script>

<template>
  <ul class="folio-pages docs-pages">
    <template v-for="group in groups" :key="group.key">
      <li v-if="group.folder" class="folio-nav docs-folder">
        <Icon name="folder" />
        <span class="folio-nav-name">{{ group.folder.title }}</span>
        <Button v-if="link === undefined" type="button" variant="ghost" size="icon-xs" class="icon-button text-base text-(--f-muted)" :aria-label="`New page in ${group.folder.title}`" @click="$emit('add', group.folder.container)">
          <Icon name="plus" :size="14" />
        </Button>
      </li>
      <li v-else-if="group.key === 'elsewhere'" class="folio-label">
        Added from another app
      </li>
      <li
        v-for="{ page, level, has, folded: away } in group.rows"
        :key="page.key"
        class="page-row"
        :class="{ target: target === page.key }"
        :style="{ '--level': level }"
        :draggable="link === undefined && !isBlank(page)"
        @dragstart="lift(page, $event)"
        @dragover="over(page, $event)"
        @dragleave="target = undefined"
        @drop="drop(page, $event)"
        @dragend="lay"
      >
        <component
          :is="link === undefined ? 'button' : 'a'"
          :type="link === undefined ? 'button' : undefined"
          :href="link?.(page)"
          class="folio-nav page-link"
          :class="{ current: current === page.key }"
          :aria-current="current === page.key ? 'page' : undefined"
          :draggable="link === undefined ? undefined : false"
          @click="$emit('open', page)"
        >
          <span v-if="page.details.icon" class="folio-emoji" aria-hidden="true">{{ page.details.icon }}</span>
          <Icon v-else name="page" />
          <span class="folio-nav-name">{{ page.title }}</span>
        </component>
        <button v-if="has" type="button" class="page-fold" :class="{ open: !away }" :aria-expanded="!away" :aria-label="`Pages in ${page.title}`" @click="fold(page, !away)">
          <Icon name="chevron-right" :size="14" />
        </button>
        <button v-if="link === undefined && !isBlank(page)" type="button" class="page-add" :aria-label="`New page in ${page.title}`" @click="$emit('add-in', page)">
          <Icon name="plus" :size="14" />
        </button>
      </li>
    </template>
  </ul>
</template>
