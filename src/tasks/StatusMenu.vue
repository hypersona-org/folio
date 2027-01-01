<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Icon from '@/components/Icon.vue'
import { DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from '@/components/ui/dropdown-menu'
import type { BoardStatus, Group } from './statuses'
import { COLORS, DEFAULTS, GROUPS, groupName, heirOf, hexOf, lastOfGroup, toneOf } from './statuses'

// The menu of one status (v55, 470:8943): its name, eight colours, its group, its place, and delete. The board's
// column menu moves a status left or right and opens the list of statuses; the list moves it up or down.
const props = defineProps<{
  status: BoardStatus
  /** The list's statuses, in board order. */
  statuses: BoardStatus[]
  /** How many to-dos show in the status. */
  count: number
  place: 'column' | 'row'
}>()

const emit = defineEmits<{ rename: [name: string], color: [hex: string], group: [group: Group], move: [by: -1 | 1], editAll: [], remove: [] }>()

const name = ref(props.status.name)
watch(() => props.status.name, next => { name.value = next })

const tone = computed(() => toneOf(props.status.color))
/** The group's own colour, as its default status has it. */
const groupHex = computed(() => hexOf(DEFAULTS.find(each => each.group === props.status.group)!.tone))
const last = computed(() => lastOfGroup(props.status, props.statuses))
const siblings = computed(() => props.statuses.filter(each => each.group === props.status.group))
const index = computed(() => siblings.value.findIndex(each => each.key === props.status.key))
const heir = computed(() => heirOf(props.status, props.statuses))
const hint = computed(() => {
  if (last.value) return `Every group keeps at least one status. ${groupName(props.status.group)} needs this one.`
  if (props.count === 0) return 'It has no to-dos.'
  const where = `${heir.value?.name ?? 'the next status'}, the first status in ${groupName(props.status.group)}.`
  return props.count === 1 ? `Its to-do moves to ${where}` : `Its ${props.count} to-dos move to ${where}`
})

function rename() {
  const next = name.value.trim()
  if (next === '' || next === props.status.name) {
    name.value = props.status.name
    return
  }
  emit('rename', next)
}
</script>

<template>
  <div class="status-menu w-60">
    <form class="px-1 pt-1 pb-2" @submit.prevent="rename">
      <input
        v-model="name"
        class="status-name-field w-full rounded-md border-2 border-(--f2-blue) px-2 py-1 text-sm outline-none"
        aria-label="Name of the status"
        maxlength="60"
        @keydown="$event.key === 'Escape' || $event.stopPropagation()"
        @blur="rename"
      >
    </form>
    <DropdownMenuLabel class="px-2 pb-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
      Colour
    </DropdownMenuLabel>
    <div class="flex items-center gap-1.5 px-2 pb-2" role="radiogroup" aria-label="Colour">
      <button
        v-for="each in COLORS"
        :key="each.tone"
        type="button"
        role="radio"
        class="swatch grid size-5 place-items-center rounded-full"
        :class="{ chosen: each.tone === tone }"
        :aria-checked="each.tone === tone"
        :aria-label="each.name"
        :title="each.name"
        @click="emit('color', each.hex)"
      >
        <span class="block size-3.5 rounded-full" :style="{ background: each.hex }" />
      </button>
    </div>
    <DropdownMenuSeparator />
    <DropdownMenuSub>
      <DropdownMenuSubTrigger class="status-group" :disabled="last">
        Group
        <span class="ml-auto flex items-center gap-1.5 text-muted-foreground">
          <span class="block size-1.5 rounded-full" :style="{ background: groupHex }" />
          {{ groupName(status.group) }}
          <Icon name="chevron-right" :size="14" />
        </span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup :model-value="status.group" @update:model-value="emit('group', $event as Group)">
          <DropdownMenuRadioItem v-for="each in GROUPS" :key="each.id" :value="each.id">
            {{ each.name }}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
    <DropdownMenuItem class="status-earlier" :disabled="index <= 0" @select="emit('move', -1)">
      {{ place === 'column' ? 'Move left' : 'Move up' }}
    </DropdownMenuItem>
    <DropdownMenuItem class="status-later" :disabled="index < 0 || index >= siblings.length - 1" @select="emit('move', 1)">
      {{ place === 'column' ? 'Move right' : 'Move down' }}
    </DropdownMenuItem>
    <DropdownMenuItem v-if="place === 'column'" class="status-edit-all" @select="emit('editAll')">
      Edit all statuses…
    </DropdownMenuItem>
    <DropdownMenuSeparator />
    <DropdownMenuItem class="status-delete text-destructive focus:text-destructive" :disabled="last" @select="emit('remove')">
      Delete status
    </DropdownMenuItem>
    <p class="status-delete-hint px-2 pb-1.5 text-xs/4 text-muted-foreground">
      {{ hint }}
    </p>
  </div>
</template>

<style scoped>
.swatch.chosen {
  box-shadow: 0 0 0 1.5px var(--f2-bg), 0 0 0 3px var(--f2-text);
}
</style>
