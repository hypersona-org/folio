<script setup lang="ts">
import { computed } from 'vue'
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import type { Left } from './last'
import type { Unsent } from './unsent'

// What a disconnect would lose, and the choice (round v327, section 1561:2): it opens only when something could not be
// sent. On a phone it is a sheet from the bottom.
const props = defineProps<{
  left: Left
  persona: string
  /** What the other persona is called, when Hypersona said. */
  nameOf: (persona: string) => string | undefined
  offline: boolean
  /** The connection to Hypersona ended: nothing can be sent until the person connects again. */
  lost: boolean
  /** Folio tries once more: the network came back. */
  sending: boolean
}>()
const emit = defineEmits<{ keep: [], another: [], disconnect: [] }>()

const ROWS = 3
const all = computed(() => props.left.unsent)
/** Four rows show as four: "and 1 more" takes the same room. */
const rows = computed(() => all.value.length <= ROWS + 1 ? all.value : all.value.slice(0, ROWS))
const more = computed(() => all.value.length - rows.value.length)
const one = computed(() => all.value.length === 1)

/** The other persona everything waits in, if there is just one. */
const elsewhere = computed(() => {
  const personas = new Set(all.value.map(each => each.persona))
  return props.left.silent === 0 && personas.size === 1 && !personas.has(props.persona) ? [...personas][0] : undefined
})
const other = computed(() => elsewhere.value === undefined ? undefined : props.nameOf(elsewhere.value))

const title = computed(() => {
  const count = all.value.length
  if (count === 0) return props.left.silent > 0 ? 'Another tab may have changes' : 'Some changes may not be sent yet'
  if (elsewhere.value !== undefined) return one.value ? '1 change waits in another persona' : `${count} changes wait in another persona`
  return one.value ? '1 change isn’t sent yet' : `${count} changes aren’t sent yet`
})

const them = computed(() => one.value ? 'it' : 'them')
const why = computed(() => {
  if (all.value.length === 0 && props.left.silent === 0) return 'Folio could not check what it still has to send. If you disconnect now, what is not sent is gone for good.'
  if (all.value.length === 0) return 'Folio is open in another tab that does not answer. Look there first. If you disconnect now, what is not sent there is gone for good.'
  const gone = one.value ? 'it is gone for good' : 'they are gone for good'
  if (elsewhere.value !== undefined) {
    const there = other.value ?? 'another persona'
    return `You made ${them.value} in ${there}. Switch to ${other.value ?? 'it'} and Folio sends ${them.value}. If you disconnect now, ${gone}.`
  }
  const refused = all.value.every(each => each.refused)
  const reason = refused
    ? `Folio tried to send ${them.value}, but Hypersona did not take ${them.value}.`
    : props.offline
      ? `You are offline, so Folio can’t send ${them.value}.`
      : props.lost ? `Folio lost its connection, so it can’t send ${them.value}.` : `Folio could not send ${them.value} just now.`
  return `${reason} If you disconnect now, ${gone}.`
})

/** A change of another persona says so where the list mixes them. */
const says = (each: Unsent) => each.persona === props.persona || elsewhere.value !== undefined ? each.what : `In ${props.nameOf(each.persona) ?? 'another persona'}`

const ICONS: Record<Unsent['kind'], string[]> = {
  page: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5'],
  todo: ['M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17z'],
  deck: ['M3 4h18M5 4v11h14V4M9 20l3-5 3 5'],
  memory: ['M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z'],
}
</script>

<template>
  <DialogRoot open @update:open="open => { if (!open) emit('keep') }">
    <DialogPortal>
      <DialogOverlay class="unsent-scrim" />
      <DialogContent class="unsent" :aria-busy="sending">
        <span class="unsent-grab" aria-hidden="true" />
        <DialogTitle class="unsent-title">
          {{ title }}
        </DialogTitle>
        <DialogDescription class="unsent-why">
          {{ why }}
        </DialogDescription>
        <ul v-if="rows.length > 0" class="unsent-list">
          <li v-for="each in rows" :key="`${each.persona} ${each.id}`">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path v-for="d in ICONS[each.kind]" :key="d" :d="d" /></svg>
            <b>{{ each.name }}</b>
            <span>{{ says(each) }}</span>
          </li>
          <li v-if="more > 0" class="unsent-more">
            and {{ more }} more
          </li>
        </ul>
        <p v-if="rows.length > 0 && left.silent > 0" class="unsent-why">
          Folio is also open in another tab that does not answer. What is not sent there goes too.
        </p>
        <p v-if="sending" class="sending" role="status">
          <span class="sending-spin" aria-hidden="true" />Sending your last changes…
        </p>
        <div class="unsent-foot">
          <button type="button" class="unsent-keep" @click="elsewhere === undefined ? emit('keep') : emit('another')">
            {{ elsewhere === undefined ? 'Keep Folio connected' : other === undefined ? 'Switch persona' : `Switch to ${other}` }}
          </button>
          <button type="button" class="unsent-go" @click="emit('disconnect')">
            {{ all.length === 0 ? 'Disconnect' : `Disconnect and lose ${them}` }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
