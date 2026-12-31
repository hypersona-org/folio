<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import PersonaMenu from '@/components/PersonaMenu.vue'
import Icon from '@/components/Icon.vue'

// The persona switcher every part of the suite shows (Figma v59 for Folio, v68 for Chronicle): the persona's picture,
// its name and its state, opening the persona menu. Each part themes it with its own colours; `compact` is the
// phone header's pill, which leaves the state out. On a phone the menu is a sheet from the bottom (style.css).
const props = withDefaults(defineProps<{
  appName: string
  personaName: string
  lost: boolean
  offline?: boolean
  /** A disconnect sends what is left: the menu stays open and says so. */
  sending?: boolean
  compact?: boolean
  rawSwitch?: boolean
  rawData?: boolean
}>(), { offline: false, sending: false, compact: false, rawSwitch: false, rawData: false })
const emit = defineEmits<{ 'another': [], 'manage': [], 'raw-data': [value: boolean], 'disconnect': [] }>()

const open = ref(false)
const initial = computed(() => props.personaName.trim().charAt(0).toUpperCase() || 'P')
const state = computed(() => props.lost ? 'Not connected' : props.offline ? 'Offline' : 'Persona')

// Esc closes the menu wherever the focus is: opening it leaves the focus on the button.
const button = ref<HTMLButtonElement>()
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || !open.value) return
  open.value = false
  button.value?.focus()
})

function then(event: 'another' | 'manage' | 'disconnect') {
  if (event === 'disconnect') {
    if (!props.sending) emit('disconnect')
    return
  }
  open.value = false
  if (event === 'another') emit('another')
  else emit('manage')
}
watch(() => props.sending, (now) => {
  if (!now) open.value = false
})
</script>

<template>
  <div class="persona-switch-wrap" :class="{ compact }">
    <button
      ref="button"
      type="button"
      class="persona-switch"
      :aria-expanded="open"
      aria-haspopup="menu"
      :aria-label="compact ? `${personaName}, ${state}: switch persona or disconnect` : undefined"
      @click="open = !open"
    >
      <span class="persona-switch-picture" aria-hidden="true">{{ initial }}</span>
      <span class="persona-switch-name">{{ personaName }}</span>
      <span v-if="!compact" class="persona-switch-state" :class="{ off: lost, away: !lost && offline }">{{ state }}</span>
      <Icon class="persona-switch-chevron" name="chevron-down" :size="14" />
    </button>
    <PersonaMenu
      v-if="open"
      :app-name="appName"
      :persona-name="personaName"
      :lost="lost"
      :sending="sending"
      :raw-switch="rawSwitch"
      :raw-data="rawData"
      @close="open = false"
      @another="then('another')"
      @manage="then('manage')"
      @raw-data="emit('raw-data', $event)"
      @disconnect="then('disconnect')"
    />
  </div>
</template>
