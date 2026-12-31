<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { DialogContent, DialogDescription, DialogOverlay, DialogRoot, DialogTitle } from 'reka-ui'
import Icon from '@/components/Icon.vue'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { StatusesState } from '@/notebook'
import StatusMenu from './StatusMenu.vue'
import type { BoardStatus, Group } from './statuses'
import { GROUPS } from './statuses'

// Edit statuses (v55): a dialog over the board on a desktop (470:9360), a page of its own on a phone (471:8997). Each
// group lists its statuses in board order, with how many to-dos each holds, and a way to add one.
const props = defineProps<{
  open: boolean
  listTitle: string
  /** The list's statuses, in board order. */
  statuses: BoardStatus[]
  count: (status: BoardStatus) => number
  state: StatusesState
  disabled: boolean
}>()

const emit = defineEmits<{
  'close': []
  'add': [group: Group, name: string]
  'rename': [status: BoardStatus, name: string]
  'color': [status: BoardStatus, hex: string]
  'group': [status: BoardStatus, group: Group]
  'move': [status: BoardStatus, by: -1 | 1]
  'place': [status: BoardStatus, index: number]
  'remove': [status: BoardStatus]
  'connect': []
}>()

const groups = computed(() => GROUPS.map(group => ({ ...group, statuses: props.statuses.filter(each => each.group === group.id) })))
const doneName = computed(() => props.statuses.find(each => each.group === 'CompletedActionStatus')?.name ?? 'Done')
const adding = ref<Group>()
const draft = ref('')
const field = ref<HTMLInputElement[]>()
const dragged = ref<BoardStatus>()
const over = ref<string>()

async function startAdd(group: Group) {
  adding.value = group
  draft.value = ''
  await nextTick()
  field.value?.[0]?.focus()
}

function add() {
  const name = draft.value.trim()
  const group = adding.value
  adding.value = undefined
  draft.value = ''
  if (name !== '' && group !== undefined) emit('add', group, name)
}

function drop(target: BoardStatus, index: number) {
  const moving = dragged.value
  dragged.value = undefined
  over.value = undefined
  if (moving === undefined || moving.key === target.key || moving.group !== target.group) return
  emit('place', moving, index)
}

function plural(count: number): string {
  return count === 1 ? '1 to-do' : `${count} to-dos`
}
</script>

<template>
  <DialogRoot :open="open" @update:open="$event || emit('close')">
    <DialogOverlay class="status-scrim" />
    <DialogContent class="status-editor" :aria-describedby="undefined">
      <button type="button" class="status-back" @click="emit('close')">
        <Icon name="back" :size="18" /> {{ listTitle }}
      </button>
      <DialogTitle class="status-title">
        <span class="wide">Statuses for {{ listTitle }}</span>
        <span class="narrow">Statuses</span>
      </DialogTitle>
      <DialogDescription class="status-intro">
        <span class="wide">Each status belongs to one of four groups. Columns follow the order here. Other apps and your assistants read the group, so they know a to-do in {{ doneName }} is done.</span>
        <span class="narrow">Each status belongs to one of four groups. Other apps and your assistants read the group.</span>
      </DialogDescription>

      <p v-if="state === 'unavailable'" class="status-unavailable" role="status">
        Folio Tasks can’t keep statuses with this connection, so the board shows the four default statuses. Connect again
        to let it keep the statuses of your lists.
        <Button size="sm" class="status-connect bg-(--f2-blue) text-(--f2-on) hover:bg-(--f2-blue)/90" @click="emit('connect')">
          Connect again
        </Button>
      </p>

      <div class="status-groups">
        <section v-for="group in groups" :key="group.id" class="status-group-block" :aria-label="group.name">
          <h3 class="status-group-name">
            {{ group.name }}
          </h3>
          <ul class="status-rows">
            <li
              v-for="(status, index) in group.statuses"
              :key="status.key"
              class="status-row"
              :class="{ over: over === status.key }"
              :draggable="!disabled && state === 'ready' && group.statuses.length > 1"
              @dragstart="dragged = status"
              @dragend="dragged = undefined; over = undefined"
              @dragover.prevent="dragged?.group === status.group && (over = status.key)"
              @dragleave="over = over === status.key ? undefined : over"
              @drop.prevent="drop(status, index)"
            >
              <span class="status-grip" aria-hidden="true">⠿</span>
              <span class="status-dot" :style="{ background: status.color ?? '#787774' }" />
              <span class="status-row-name">{{ status.name }}</span>
              <span class="status-count">{{ plural(count(status)) }}</span>
              <DropdownMenu>
                <DropdownMenuTrigger as-child>
                  <Button variant="ghost" size="icon-xs" class="status-more" :aria-label="`More for ${status.name}`" :disabled="disabled || state !== 'ready'">
                    <Icon name="more" :size="16" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <StatusMenu
                    :status="status"
                    :statuses="statuses"
                    :count="count(status)"
                    place="row"
                    @rename="emit('rename', status, $event)"
                    @color="emit('color', status, $event)"
                    @group="emit('group', status, $event)"
                    @move="emit('move', status, $event)"
                    @remove="emit('remove', status)"
                  />
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          </ul>
          <form v-if="adding === group.id" class="status-add-form" @submit.prevent="add">
            <Icon name="plus" :size="14" />
            <input ref="field" v-model="draft" :aria-label="`Name of the new status in ${group.name}`" placeholder="Name of the status" maxlength="60" @keydown.esc.stop="adding = undefined" @blur="add">
          </form>
          <button v-else type="button" class="status-add" :disabled="disabled || state !== 'ready'" @click="startAdd(group.id)">
            <Icon name="plus" :size="14" /> Add status
          </button>
        </section>
      </div>

      <footer class="status-foot">
        <p>Every group keeps at least one status. Deleting a status moves its to-dos to the first status of its group.</p>
        <Button class="status-done bg-(--f2-blue) text-(--f2-on) hover:bg-(--f2-blue)/90" @click="emit('close')">
          Done
        </Button>
      </footer>
    </DialogContent>
  </DialogRoot>
</template>
