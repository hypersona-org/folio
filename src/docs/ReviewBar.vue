<script setup lang="ts">
import { Button } from '@/components/ui/button'
import Icon from '@/components/Icon.vue'
import AgentMark from '@/suite/AgentMark.vue'

/** The bar at the foot of a page with suggestions: who made them, one step at a time through them, and Accept all. */
defineProps<{
  agents: string[]
  count: number
  /** The place of the open suggestion, from 1. */
  at?: number
  /** True when no suggestion fits the page any more, so there is nothing to accept. */
  blocked: boolean
}>()
defineEmits<{ step: [by: 1 | -1], acceptAll: [] }>()
</script>

<template>
  <section class="review-bar" :class="{ stepping: at !== undefined }" aria-label="Suggestions">
    <AgentMark />
    <p class="review-text">
      <span class="review-who"><strong>{{ agents.join(', ') }}</strong> suggested </span>{{ count }} {{ count === 1 ? 'change' : 'changes' }}
    </p>
    <span class="review-steps">
      <button type="button" aria-label="Previous suggestion" @click="$emit('step', -1)">
        <Icon name="chevron-right" :size="18" class="review-back" />
      </button>
      <output class="review-at">{{ at === undefined ? '' : `${at} of ${count}` }}</output>
      <button type="button" aria-label="Next suggestion" @click="$emit('step', 1)">
        <Icon name="chevron-right" :size="18" />
      </button>
    </span>
    <Button type="button" size="sm" class="review-all" :disabled="blocked" @click="$emit('acceptAll')">
      {{ count === 1 ? 'Accept' : 'Accept all' }}
    </Button>
  </section>
</template>
