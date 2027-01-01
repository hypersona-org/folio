<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef } from 'vue'
import type { Client, OAuthSession, Remembered } from '@hypersona-org/sdk'
import { bearerFetch } from '@hypersona-org/sdk'
import Board from '@/components/Board.vue'
import type { OpenOptions } from '@/notebook'
import { LostAccess, Notebook } from '@/notebook'
import type { Config, Persona } from '@/session'
import { clientIdOf } from '@/session'
import { HeldDeletes, heldKey } from '@/suite/held'
import { useSideList } from '@/suite/side'
import { STORE_NOW, useSuite } from '@/suite/suite'
import { Writers } from './writers'

// Folio Tasks: the to-dos of one persona, on the Folio board. It was Ownderlist (THU-436, THU-509).
const props = defineProps<{
  config: Config
  session: OAuthSession
  client: Client
  persona: Persona
  /** Where the app keeps where the to-dos live, so the next open is quicker. */
  remember?: Remembered
  /** How often the to-dos are read again while no live stream is open, in milliseconds. 0 turns it off. */
  refreshMs?: number
  /** Replaces where the device copy and the outbox are kept, for tests. */
  sync?: OpenOptions['sync']
  /** Replaces the network, for tests. */
  fetch?: typeof fetch
}>()

const suite = useSuite()
let forgotten = false

// The board shows at once: the copy kept on this device, or placeholder rows until the first read.
const notebook = shallowRef(Notebook.open(props.client, props.remember, {
  onLost: lose,
  sync: { ...(props.refreshMs === undefined ? {} : { refreshEvery: props.refreshMs }), ...props.sync },
}))
const request: typeof fetch = props.fetch ?? ((...args) => fetch(...args))
const writers = new Writers({
  issuer: props.config.issuer,
  persona: props.persona.id,
  own: clientIdOf(props.config, window.location.origin),
  authorized: bearerFetch(props.session, props.config.issuer, request),
  open: request,
  ...(props.remember === undefined ? {} : { remember: props.remember }),
})
const side = useSideList(props.client, { decks: true, ...(props.sync === undefined ? {} : { sync: props.sync }) })
notebook.value.opened.then(() => side.start(), (error: unknown) => {
  if (error instanceof LostAccess) lose()
  else suite.fail(error)
})

const held = new HeldDeletes(heldKey('tasks', props.persona.id), notebook.value.holder)
void held.resume(notebook.value.opened)
suite.beforeDisconnect(async () => {
  window.dispatchEvent(new Event(STORE_NOW))
  await held.finish(notebook.value.opened)
  await notebook.value.flush()
})
suite.onDisconnect(() => {
  forgotten = true
  held.forget()
  writers.forget()
  return notebook.value.forget()
})

function lose() {
  const onScreen = notebook.value.state.loaded
  if (!onScreen) {
    forgotten = true
    notebook.value.close()
  }
  suite.lose(onScreen)
}

onBeforeUnmount(() => {
  writers.close()
  if (forgotten) return
  held.close()
  notebook.value.close()
})

const personaName = computed(() => props.persona.name ?? 'Your persona')
</script>

<template>
  <Board
    :notebook="notebook"
    :held="held"
    :writers="writers"
    :persona-name="personaName"
    :issuer="config.issuer"
    :lost="suite.lost"
    :busy="suite.busy"
    :switched-to="suite.switchedTo"
    @lost="lose"
    @connect="suite.connect()"
    @another="suite.another()"
    @manage="suite.manage()"
    @disconnect="suite.disconnect()"
  />
</template>
