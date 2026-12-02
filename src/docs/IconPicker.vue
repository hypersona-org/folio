<script setup lang="ts">
import { computed, ref } from 'vue'
import { findEmoji } from './emoji'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/** Picks a page's icon, an emoji (round v126). A panel under the icon on a wide screen, a bottom sheet on a phone. */
defineProps<{ phone?: boolean, hasIcon: boolean }>()
const emit = defineEmits<{ pick: [emoji: string], remove: [], close: [] }>()
const query = ref('')
const found = computed(() => findEmoji(query.value))
</script>

<template>
  <div v-if="phone" class="sheet-scrim" @click="emit('close')" />
  <div class="icon-picker" :class="{ 'phone-sheet': phone }" role="dialog" aria-label="Icon">
    <div class="picker-head">
      <p class="picker-title">
        Icon
      </p>
      <Button v-if="hasIcon" type="button" variant="ghost" size="sm" class="remove-icon text-(--f-muted)" @click="emit('remove')">
        Remove
      </Button>
    </div>
    <Input v-model="query" class="icon-search" placeholder="Search, such as garden or plan" aria-label="Search icons" />
    <div class="emoji-grid">
      <button v-for="emoji in found" :key="emoji" type="button" class="emoji-choice" :aria-label="emoji" @click="emit('pick', emoji)">
        {{ emoji }}
      </button>
      <p v-if="found.length === 0" class="picker-note">
        No icon for “{{ query }}”.
      </p>
    </div>
  </div>
</template>
