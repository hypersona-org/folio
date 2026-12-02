<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Input } from '@/components/ui/input'
import type { Person } from './library'

/** The list that opens on @: the people from your Hypersona that Folio may read. */
const props = defineProps<{ people: Person[], at: DOMRect }>()
const emit = defineEmits<{ pick: [person: Person], close: [] }>()
const query = ref('')
const input = ref<InstanceType<typeof Input>>()
const found = computed(() => props.people.filter(p => p.name.toLowerCase().includes(query.value.trim().toLowerCase())).slice(0, 8))
const style = computed(() => ({ left: `${props.at.left}px`, top: `${props.at.bottom + 6}px` }))
onMounted(() => (input.value?.$el as HTMLInputElement | undefined)?.focus())
</script>

<template>
  <button type="button" class="popover-away" aria-label="Close" tabindex="-1" @click="emit('close')" />
  <div class="people-picker" role="dialog" aria-label="Mention a person" :style="style" @keydown.esc="emit('close')">
    <Input ref="input" v-model="query" aria-label="Search people" placeholder="Search people" @keydown.enter.prevent="found[0] && emit('pick', found[0])" />
    <ul v-if="found.length > 0">
      <li v-for="person in found" :key="person.id">
        <button type="button" @click="emit('pick', person)">
          <span class="person-initial">{{ person.name.slice(0, 1) }}</span>{{ person.name }}
        </button>
      </li>
    </ul>
    <p v-else class="picker-empty">
      {{ people.length === 0 ? 'No people in your Hypersona that Folio may read.' : 'Nobody by that name.' }}
    </p>
    <p class="picker-foot">
      From your people in Hypersona. Folio only reads them.
    </p>
  </div>
</template>
