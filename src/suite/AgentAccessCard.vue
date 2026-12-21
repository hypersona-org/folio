<script setup lang="ts">
import { computed } from 'vue'
import HypersonaGlyph from '@/components/HypersonaGlyph.vue'

/**
 * What an agent may do here, as Hypersona sets it. The card is read-only: the app cannot change an agent's access,
 * and says so. `rows` are shown only when the app knows them; it never guesses another client's grant.
 */
const props = defineProps<{
  agent: string
  persona: string
  /** Where the person manages access, in Hypersona. */
  manage: string
  rows?: { allowed: boolean, text: string }[]
  app: string
}>()

/** "Claude’s", "Your assistants’". */
const possessive = computed(() => props.agent.endsWith('s') ? `${props.agent}’` : `${props.agent}’s`)
/** The same inside a sentence: "your assistants’". */
const named = computed(() => possessive.value.replace(/^Your /, 'your '))
</script>

<template>
  <section class="access-card" :aria-label="`${possessive} access`">
    <header>
      <HypersonaGlyph class="access-glyph" />
      <div>
        <h2>{{ possessive }} access</h2>
        <p>Set in Hypersona, for {{ persona }}</p>
      </div>
    </header>
    <ul v-if="rows && rows.length > 0">
      <li v-for="row in rows" :key="row.text">
        <span class="access-answer" :class="{ no: !row.allowed }">{{ row.allowed ? 'Yes' : 'No' }}</span>
        {{ row.text }}
      </li>
    </ul>
    <p v-else class="access-text">
      {{ app }} shows {{ named }} changes as suggestions, and changes the page only when you accept one.
    </p>
    <a class="access-manage" :href="manage" target="_blank" rel="noopener">Manage in Hypersona <span aria-hidden="true">↗</span></a>
  </section>
</template>
