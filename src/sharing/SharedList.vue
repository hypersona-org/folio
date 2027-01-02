<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import Icon from '@/components/Icon.vue'
import { useSuite } from '@/suite/suite'
import { KIND_ICONS, sharedHref, useShared } from './shared'
import { nameOf } from './withme'

// "Shared with you" in the sidebar (rounds v235 and v326): what other people share, under the person's own pages, with
// who shares it. Where Folio may not see it yet, a card says where the person turns that on.
const suite = useSuite()
const shared = useShared()

const here = ref(window.location.hash)
const moved = () => { here.value = window.location.hash }
onMounted(() => window.addEventListener('hashchange', moved))
onBeforeUnmount(() => window.removeEventListener('hashchange', moved))
const isOpen = (href: string) => suite.config.part === 'shared' && href.endsWith(here.value) && here.value !== ''
</script>

<template>
  <section v-if="shared && (shared.state.list.state === 'off' || shared.entries.length > 0)" class="shared-with-you" aria-labelledby="shared-with-you">
    <h2 id="shared-with-you" class="folio-label">
      Shared with you
    </h2>
    <p v-if="shared.state.list.state === 'off'" class="shared-off">
      See the lists, pages and decks people share with you.
      <a :href="shared.state.list.turnOn" target="_blank" rel="noopener">Turn on in Hypersona</a>
    </p>
    <ul v-else class="folio-pages">
      <li v-for="entry in shared.entries" :key="entry.key">
        <a class="folio-nav" :class="{ current: isOpen(sharedHref(entry)) }" :href="sharedHref(entry)" :aria-current="isOpen(sharedHref(entry)) ? 'page' : undefined">
          <Icon :name="KIND_ICONS[entry.kind]" />
          <span class="folio-nav-name">{{ nameOf(entry) }}</span>
          <span v-if="entry.from" class="shared-from">{{ entry.from }}</span>
        </a>
      </li>
    </ul>
  </section>
</template>
