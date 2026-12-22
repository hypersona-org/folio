<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { Client, OAuthSession } from '@hypersona-org/sdk'
import Icon from '@/components/Icon.vue'
import type { Config, Persona } from '@/session'
import AgentMark from '@/suite/AgentMark.vue'
import FolioShell from '@/suite/FolioShell.vue'
import { partHref, useSuite } from '@/suite/suite'
import type { Finder } from '@/suite/switcher'
import { found } from '@/suite/switcher'
import type { MemoryKind, SyncOverrides } from './memory'
import { KINDS, OTHER, day } from './memory'
import type { Memory } from './store'
import { LostAccess, MemoryStore } from './store'
import './memories.css'

// What assistants remember about the person, and where they correct it (round v245, THU-1163).

const props = defineProps<{
  config: Config
  session: OAuthSession
  client: Client
  persona: Persona
  /** Replaces where the device copies and the outbox are kept, for tests. */
  sync?: SyncOverrides
}>()
const suite = useSuite()

const store = new MemoryStore(props.client, {
  onLost: () => suite.lose(store.state.phase === 'ready'),
  clientId: props.config.clientId ?? `${window.location.origin}/client.json`,
  ...(props.sync === undefined ? {} : { sync: props.sync }),
})
const { state } = store
suite.onDisconnect(() => store.forget())

const personaName = computed(() => props.persona.name ?? 'this persona')
const initial = computed(() => (props.persona.name ?? 'You').trim().charAt(0).toUpperCase())
const phonePane = ref<'side' | 'main'>('main')

onMounted(async () => {
  try {
    await store.open()
  }
  catch (error) {
    if (error instanceof LostAccess) suite.lose(false)
    else suite.fail(error)
  }
})
onBeforeUnmount(() => {
  clearTimeout(toastTimer)
  store.close()
})

const ALL = 'All'
const tab = ref(ALL)
const hasOther = computed(() => state.memories.some(memory => memory.group === OTHER))
const groups = computed(() => [...KINDS.map(kind => kind.group), ...(hasOther.value ? [OTHER] : [])])
/** The tab shown: Other goes away with its last memory. */
const chosen = computed(() => (tab.value === ALL || groups.value.includes(tab.value) ? tab.value : ALL))
const shown = computed(() => groups.value
  .filter(group => chosen.value === ALL || chosen.value === group)
  .map(group => ({ group, rows: state.memories.filter(memory => memory.group === group) }))
  .filter(({ rows }) => rows.length > 0))

const openedKey = ref<string>()
const editingKey = ref<string>()
const draft = ref('')
const isOpen = (memory: Memory) => openedKey.value !== undefined && store.keyOf(openedKey.value) === memory.key
const isEditing = (memory: Memory) => editingKey.value !== undefined && store.keyOf(editingKey.value) === memory.key
/** The memories the person changed in Folio: just now, or as Hypersona says once a memory is opened. */
const changed = ref<Record<string, 'You changed it just now' | 'You changed it'>>({})

async function toggle(memory: Memory) {
  if (isOpen(memory)) {
    openedKey.value = undefined
    return
  }
  openedKey.value = memory.key
  if (memory.mine || changed.value[memory.key] !== undefined) return
  if (await store.changedHere(memory)) changed.value[memory.key] ??= 'You changed it'
}

const page = ref<HTMLElement>()
async function focusField() {
  await nextTick()
  page.value?.querySelector('textarea')?.focus()
}

function edit(memory: Memory) {
  writing.value = false
  editingKey.value = memory.key
  draft.value = store.textOf(memory)
  void focusField()
}

const readers = (memory: Memory) => (memory.mine || memory.writer === undefined ? 'Your assistants read' : `${memory.writer} reads`)

function save(memory: Memory) {
  const text = draft.value.trim()
  if (text === '') return
  editingKey.value = undefined
  openedKey.value = undefined
  if (text === store.textOf(memory)) return
  const undo = store.change(memory, text)
  const before = changed.value[memory.key]
  if (!memory.mine) changed.value[memory.key] = 'You changed it just now'
  showToast(`Saved. ${readers(memory)} your version from now on.`, () => {
    undo()
    if (before === undefined) delete changed.value[memory.key]
    else changed.value[memory.key] = before
  })
}

function remove(memory: Memory) {
  openedKey.value = undefined
  showToast('Memory deleted', store.remove(memory))
}

const writing = ref(false)
const kind = ref<MemoryKind>('Preference')
function write(text = '') {
  if (state.phase !== 'ready') return
  editingKey.value = undefined
  kind.value = KINDS.find(each => each.group === chosen.value)?.id ?? 'Preference'
  draft.value = text
  writing.value = true
  phonePane.value = 'main'
  void focusField()
}
function add() {
  if (draft.value.trim() === '') return
  store.add(draft.value, kind.value)
  writing.value = false
  const group = KINDS.find(each => each.id === kind.value)!.group
  if (chosen.value !== ALL) tab.value = group
}

const toast = shallowRef<{ text: string, undo: () => void }>()
let toastTimer: ReturnType<typeof setTimeout> | undefined
function showToast(text: string, undo: () => void) {
  clearTimeout(toastTimer)
  toast.value = { text, undo }
  toastTimer = setTimeout(() => { toast.value = undefined }, 8000)
}
function undoLast() {
  toast.value?.undo()
  toast.value = undefined
}

/** The memory's own page in Hypersona. Its earlier versions show there only: an app may not read them (THU-489). */
function historyHref(memory: Memory): string | undefined {
  if (memory.resource === undefined) return undefined
  return `${props.config.issuer}/admin/things/${new URL(memory.resource).pathname.split('/').at(-1)}`
}
function docHref(resource: string): string | undefined {
  const base = partHref(props.config, 'docs', props.persona)
  return base === undefined ? undefined : `${base}#${encodeURIComponent(resource)}`
}

const finder: Finder = (query) => {
  if (state.phase !== 'ready') return []
  const items = state.memories.filter(memory => found(memory.text, query)).slice(0, 8).map(memory => ({
    id: `memory-${memory.key}`,
    title: memory.text,
    hint: memory.group,
    tile: 'violet' as const,
    run: () => {
      tab.value = ALL
      phonePane.value = 'main'
      if (!isOpen(memory)) void toggle(memory)
      void nextTick(() => page.value?.querySelector('.mem-row[aria-expanded="true"]')?.scrollIntoView({ block: 'center' }))
    },
  }))
  const title = query === '' ? 'New memory' : `New memory “${query}”`
  return [{ label: 'Memories', items }, { label: 'Actions', items: [{ id: 'new-memory', title, tile: 'plus' as const, run: () => write(query) }] }]
}
</script>

<template>
  <FolioShell :trail="['Memories']" :finder="finder" :phone-pane="phonePane" :offline="state.offline">
    <template v-if="state.pages.length > 0" #pages>
      <ul class="folio-pages">
        <li v-for="doc in state.pages" :key="doc.resource">
          <a class="folio-nav" :href="docHref(doc.resource)">
            <Icon name="page" :size="16" /><span class="folio-nav-name">{{ doc.title }}</span>
          </a>
        </li>
      </ul>
    </template>

    <main ref="page" class="mem">
      <button class="mem-back" type="button" @click="phonePane = 'side'">
        ‹ Folio
      </button>
      <h1>Memories</h1>
      <p class="mem-lead">
        What your assistants remember about you in {{ personaName }}. Change what is wrong, and they read your version.
      </p>

      <p v-if="state.phase === 'loading'" class="mem-note" role="status">
        Reading your memories…
      </p>

      <section v-else-if="state.phase === 'refused'" class="mem-empty">
        <span class="mem-pic"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg></span>
        <h2>Folio can’t see your memories yet</h2>
        <p>They are sensitive, so Hypersona asks you first.</p>
        <button class="mem-go" type="button" :disabled="suite.busy" @click="suite.allowMemories()">
          Let Folio show them
        </button>
        <!-- The notice promises to say so before a change takes effect, and Folio uses no memories before this. -->
        <p class="mem-notice">
          We updated our <a href="/legal/privacy">privacy notice</a> for this.
        </p>
      </section>

      <template v-else>
        <p v-if="state.refused" class="mem-problem" role="alert">
          Hypersona did not take your change to “{{ state.refused }}”.
          <button type="button" @click="store.dismissRefused()">
            Close
          </button>
        </p>

        <div v-if="state.memories.length > 0" class="mem-tabs" role="group" aria-label="Which memories">
          <button v-for="each in [ALL, ...groups]" :key="each" type="button" :aria-pressed="chosen === each" @click="tab = each">
            {{ each }}
          </button>
          <button class="mem-new" type="button" @click="write()">
            New memory
          </button>
        </div>

        <form v-if="writing" class="mem-write" aria-label="New memory" @submit.prevent="add" @keydown.esc="writing = false">
          <textarea v-model="draft" rows="2" aria-label="Memory" @keydown.ctrl.enter="add" @keydown.meta.enter="add" />
          <div class="mem-kinds" role="radiogroup" aria-label="Kind">
            <label v-for="each in KINDS" :key="each.id"><input v-model="kind" type="radio" name="memory-kind" :value="each.id">{{ each.one }}</label>
          </div>
          <div class="mem-actions">
            <button class="mem-go" type="submit" :disabled="draft.trim() === ''">
              Save
            </button>
            <button type="button" @click="writing = false">
              Cancel
            </button>
          </div>
        </form>

        <section v-if="state.memories.length === 0 && !writing" class="mem-empty">
          <span class="mem-pic"><svg viewBox="0 0 16 16" width="24" height="24" aria-hidden="true"><path d="M8 0c.5 3.9 2.1 5.5 6 6-3.9.5-5.5 2.1-6 6-.5-3.9-2.1-5.5-6-6 3.9-.5 5.5-2.1 6-6Z" fill="currentColor" transform="translate(0 2)" /></svg></span>
          <h2>Nothing remembered yet</h2>
          <p>Tell Claude “remember that I like short answers”, and it shows up here. You can also write one yourself.</p>
          <button class="mem-go" type="button" @click="write()">
            Write a memory
          </button>
        </section>
        <p v-else-if="shown.length === 0 && !writing" class="mem-note">
          Nothing here yet.
        </p>

        <section v-for="{ group, rows } in shown" :key="group" class="mem-group">
          <h2>{{ group }}</h2>
          <ul>
            <li v-for="memory in rows" :key="memory.key" :class="{ opened: isOpen(memory) || isEditing(memory) }">
              <form v-if="isEditing(memory)" @submit.prevent="save(memory)" @keydown.esc="editingKey = undefined">
                <textarea v-model="draft" rows="2" aria-label="Memory" @keydown.ctrl.enter="save(memory)" @keydown.meta.enter="save(memory)" />
                <div class="mem-actions">
                  <button class="mem-go" type="submit" :disabled="draft.trim() === ''">
                    Save
                  </button>
                  <button type="button" @click="editingKey = undefined">
                    Cancel
                  </button>
                </div>
              </form>
              <template v-else>
                <button class="mem-row" type="button" :aria-expanded="isOpen(memory)" @click="toggle(memory)">
                  <span class="mem-text">{{ memory.text }}</span>
                  <span class="mem-by">
                    <span v-if="memory.mine" class="mem-me" aria-hidden="true">{{ initial }}</span><AgentMark v-else />
                    <span>{{ [memory.mine ? 'You wrote this' : memory.writer ?? 'An assistant or app', day(memory.learned), changed[memory.key]].filter(Boolean).join(' · ') }}</span>
                  </span>
                </button>
                <div v-if="memory.problem" class="mem-problem" role="alert">
                  <p>{{ memory.problem.text }}</p>
                  <button type="button" @click="store.retry(memory)">
                    {{ memory.problem.kind === 'conflict' ? 'Use mine' : 'Try again' }}
                  </button>
                  <button type="button" @click="store.dismiss(memory)">
                    Leave it
                  </button>
                </div>
                <div v-if="isOpen(memory)" class="mem-actions">
                  <button type="button" @click="edit(memory)">
                    Change
                  </button>
                  <a v-if="historyHref(memory)" :href="historyHref(memory)" target="_blank" rel="noopener">See earlier versions</a>
                  <button class="red" type="button" @click="remove(memory)">
                    Delete
                  </button>
                </div>
              </template>
            </li>
          </ul>
        </section>
      </template>
    </main>

    <div class="mem-toast-place" role="status">
      <p v-if="toast" class="mem-toast">
        <span>{{ toast.text }}</span><button type="button" @click="undoLast">
          Undo
        </button>
      </p>
    </div>
  </FolioShell>
</template>
