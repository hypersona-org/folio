<script setup lang="ts">
import type { Suggestion } from '@/docs/suggestions'
import { label, summary } from '@/docs/suggestions'
import { Button } from '@/components/ui/button'

/** The Suggestions list of the right panel: one card per suggestion, open with a click, and Accept all. */
defineProps<{ suggestions: Suggestion[], active?: string, stale?: Set<string> }>()
defineEmits<{ open: [suggestion: Suggestion, at: DOMRect], acceptAll: [] }>()

const keyOf = (s: Suggestion) => s.id
</script>

<template>
  <section class="suggestions" aria-labelledby="suggestions-heading">
    <header class="panel-head">
      <h2 id="suggestions-heading">
        Suggestions <span class="count">{{ suggestions.length }}</span>
      </h2>
      <Button v-if="suggestions.length > 1" type="button" variant="link" size="xs" class="h-auto p-0 text-(--f-agent)" @click="$emit('acceptAll')">
        Accept all
      </Button>
    </header>
    <p v-if="suggestions.length === 0" class="panel-empty">
      No suggestions on this page. When an agent you allowed suggests a change, it shows here and in the page.
    </p>
    <ul v-else>
      <li v-for="s in suggestions" :key="keyOf(s)">
        <button
          type="button"
          class="suggestion-card"
          :class="{ active: active === keyOf(s), stale: stale?.has(keyOf(s)) }"
          @click="$emit('open', s, ($event.currentTarget as HTMLElement).getBoundingClientRect())"
        >
          <span class="suggestion-label">{{ label(s) }}</span>
          <span class="suggestion-summary">{{ summary(s) }}</span>
          <span v-if="stale?.has(keyOf(s))" class="suggestion-stale">The page changed here. Reject it or ask again.</span>
        </button>
      </li>
    </ul>
  </section>
</template>
