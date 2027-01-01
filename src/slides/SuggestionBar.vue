<script setup lang="ts">
import { computed } from 'vue'
import { Button } from '@/components/ui/button'
import Icon from '@/components/Icon.vue'
import type { PlacedSuggestion } from './tracked'
import { summary } from './tracked'

/**
 * The bar under the slide on a desktop. On a slide with a suggestion it says what changes and takes the answer; on any
 * other slide it says how many there are, and its steps go to them. It never offers to accept a change that does not
 * show on the slide above it.
 */
const props = defineProps<{
  /** The suggestion on the slide that shows, if there is one. */
  item?: PlacedSuggestion
  /** Its place among the suggestions, from 1. */
  at?: number
  /** Suggestions that still fit the deck, and those that no longer do. */
  count: number
  stale: number
  agent: string
}>()
defineEmits<{ accept: [], reject: [], step: [by: 1 | -1], open: [] }>()

const changes = (count: number) => `${count} ${count === 1 ? 'change' : 'changes'}`
const words = computed(() => {
  if (props.item !== undefined) return `· ${summary(props.item)}`
  if (props.count > 0) return `suggested ${changes(props.count)}`
  return `suggested ${changes(props.stale)}, now out of date`
})
</script>

<template>
  <section class="suggestion-bar" aria-label="Suggestions">
    <img src="./icons/agent.svg" alt="" width="22" height="22">
    <p class="suggestion-words" :title="item === undefined ? undefined : summary(item)">
      <strong>{{ item?.suggestion.author ?? agent }}</strong> {{ words }}
    </p>
    <template v-if="item">
      <Button variant="ghost" size="sm" class="bar-reject" @click="$emit('reject')">
        Reject
      </Button>
      <Button size="sm" class="bar-accept" @click="$emit('accept')">
        Accept
      </Button>
    </template>
    <Button v-else-if="count === 0" variant="ghost" size="sm" class="bar-open" @click="$emit('open')">
      Show
    </Button>
    <span v-if="count > 1 || (count === 1 && !item)" class="suggestion-steps">
      <button type="button" aria-label="Previous suggestion" @click="$emit('step', -1)">
        <Icon name="chevron-right" :size="16" class="step-back" />
      </button>
      <output>{{ at === undefined ? '' : `${at} of ${count}` }}</output>
      <button type="button" aria-label="Next suggestion" @click="$emit('step', 1)">
        <Icon name="chevron-right" :size="16" />
      </button>
    </span>
  </section>
</template>

<style scoped>
.suggestion-bar {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-self: center;
  align-items: center;
  gap: 6px 10px;
  max-width: 100%;
  padding: 6px 8px 6px 12px;
  border-radius: 14px;
  background: var(--f2-card);
  box-shadow: var(--f2-raise);
  font-size: 13px;
  line-height: 18px;
}

.suggestion-words {
  flex: 1 1 140px;
  min-width: 0;
  margin: 0 8px 0 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Accepting is the agent's colour in the frame. */
.bar-accept {
  background: var(--f2-agent);
}

.bar-accept:hover {
  background: color-mix(in srgb, var(--f2-agent) 88%, var(--f2-text));
}

.suggestion-steps {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  padding-left: 8px;
  border-left: 1px solid var(--f2-line);
  color: var(--f2-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.suggestion-steps button {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: inherit;
  cursor: pointer;
}

.suggestion-steps button:hover {
  background: var(--f2-hover);
}

.suggestion-steps button:focus-visible {
  outline: 2px solid var(--f2-agent);
}

.step-back {
  transform: scaleX(-1);
}
</style>
