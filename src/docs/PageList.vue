<script setup lang="ts">
import { computed } from 'vue'
import { Button } from '@/components/ui/button'
import Icon from '@/components/Icon.vue'
import type { Folder, Page } from './pages'

// The person's pages in the sidebar, with their own icons, in the folders they are in. In Docs a press opens the page;
// elsewhere each page is a link to it.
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
defineEmits<{ open: [page: Page], add: [folder: string] }>()

const within = (folder: string | undefined) => props.pages.filter(page => page.folder === folder)
const groups = computed(() => [
  ...props.folders.map(folder => ({ key: folder.container, folder, pages: within(folder.container) })),
  { key: props.home, folder: undefined, pages: within(props.home) },
  { key: 'elsewhere', folder: undefined, pages: within(undefined) },
].filter(group => group.folder !== undefined || group.pages.length > 0))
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
      <li v-for="page in group.pages" :key="page.key">
        <component
          :is="link === undefined ? 'button' : 'a'"
          :type="link === undefined ? 'button' : undefined"
          :href="link?.(page)"
          class="folio-nav page-link"
          :class="{ current: current === page.key, nested: group.folder !== undefined }"
          :aria-current="current === page.key ? 'page' : undefined"
          @click="$emit('open', page)"
        >
          <span v-if="page.details.icon" class="folio-emoji" aria-hidden="true">{{ page.details.icon }}</span>
          <Icon v-else name="page" />
          <span class="folio-nav-name">{{ page.title }}</span>
        </component>
      </li>
    </template>
  </ul>
</template>
