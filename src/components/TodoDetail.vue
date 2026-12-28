<script setup lang="ts">
import { computed, defineAsyncComponent, defineComponent, h, nextTick, ref, watch } from 'vue'
import Icon from './Icon.vue'
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { BoardStatus } from '@/tasks/statuses'
import { toneOf } from '@/tasks/statuses'
import type { Todo } from '@/generated/todo'
import { addedLong, dueFromInput, dueLong, dueToInput } from '@/dates'
import type { Item, List } from '@/notebook'
import { conflicting, isDone } from '@/notebook'
import { sortedTags } from '@/tasks/tags'

// The note's editor is Milkdown, a chunk of its own (shared with Folio Docs), so the board opens without it. Until it is
// there, and when it cannot be fetched, the note shows as the text it is.
type NoteFormat = 'bold' | 'italic' | 'bullets'
const PlainNote = defineComponent({
  props: { markdown: { type: String, default: '' } },
  setup: plain => () => h('div', { class: 'note-body note-plain' }, plain.markdown),
})
const NoteEditor = defineAsyncComponent({
  loader: () => import('./NoteEditor.vue'),
  loadingComponent: PlainNote,
  errorComponent: PlainNote,
  delay: 0,
})

const props = defineProps<{
  item: Item
  steps: Item[]
  listName: string
  /** The status the to-do shows in, of the statuses of its own list. */
  status: BoardStatus | undefined
  /** The statuses of the to-do's list, in board order. */
  statuses: BoardStatus[]
  /** Where the back button on a phone goes: the list or smart list the to-do was opened from. */
  backName: string
  /** The person's lists, for moving the to-do. */
  lists: List[]
  /** The list the to-do is in, or undefined for the Inbox. */
  listKey: string | undefined
  personaName: string
  issuer: string
  /** The raw data mode is on: the panel gets a second tab with the stored document. */
  rawData: boolean
  disabled: boolean
  /** Reads the document as Hypersona keeps it, for the raw data tab. */
  stored: () => Promise<string | undefined>
}>()

const emit = defineEmits<{
  'close': []
  'change': [patch: Partial<Record<keyof Todo, Todo[keyof Todo] | undefined>>]
  'done': [value: boolean]
  /** Puts the to-do in another status of its list. */
  'status': [status: BoardStatus]
  'step': [name: string]
  'step-done': [step: Item, value: boolean]
  'step-remove': [step: Item]
  /** Renames a step. */
  'step-rename': [step: Item, name: string]
  'remove': []
  /** Moves the to-do to a list, or to the Inbox for undefined. */
  'move': [container: string | undefined]
  /** Makes a list with this name and moves the to-do there. */
  'move-new': [title: string]
  'use-mine': []
  'keep-theirs': []
}>()

const tab = ref<'details' | 'raw'>('details')
/** The panel takes the whole page beside the sidebar, for a long note. Wide screens only. */
const wide = ref(false)
const name = ref(props.item.entity.data.name)
const step = ref('')
/** What is typed in each step's name, by the step, until it is saved. */
const stepNames = ref<Record<string, string>>({})
/** The note's editor, or the plain text shown until it is there: that one has nothing to save or format. */
const note = ref<{ save?: () => void, format?: (what: NoteFormat) => void }>()
const dateField = ref<HTMLInputElement>()
const copied = ref(false)
/** The list picker is open. */
const picking = ref(false)
const naming = ref(false)
const newList = ref('')
const newListField = ref<HTMLInputElement>()
const picker = ref<HTMLElement>()

const todo = computed(() => props.item.entity.data)
/** The to-do's tags (todo 1.4.0). Storage keeps them as a set, in no order, so they show by the alphabet and stay put. */
const tags = computed(() => sortedTags(todo.value.tags))
const tag = ref('')
/** Adds what is typed as a tag: trimmed, and once only, whatever its capitals. */
function addTag() {
  const text = tag.value.trim()
  tag.value = ''
  if (text === '' || tags.value.some(each => each.toLowerCase() === text.toLowerCase())) return
  emit('change', { tags: [...tags.value, text] })
}
/** Enter or a comma ends a tag; Backspace in the empty field takes the last one off. */
function onTagKey(event: KeyboardEvent) {
  if (event.isComposing) return
  if (event.key === 'Enter' || event.key === ',') {
    event.preventDefault()
    addTag()
  }
  else if (event.key === 'Backspace' && tag.value === '' && tags.value.length > 0) {
    removeTag(tags.value[tags.value.length - 1]!)
  }
}
function removeTag(text: string) {
  const left = tags.value.filter(each => each !== text)
  // A to-do without tags stores none, not an empty set.
  emit('change', { tags: left.length === 0 ? undefined : left })
}
const done = computed(() => isDone(props.item))
const stepsDone = computed(() => props.steps.filter(isDone).length)
/** Where the to-do stands with Hypersona, for the last line of the panel (frame 494:9194). Nothing while it is on its way. */
const saved = computed(() => {
  if (props.item.mark === 'not-saved' || props.item.mark === 'failed') return 'Not saved yet'
  return props.item.mark === undefined && props.item.entity.resource !== undefined ? 'Saved' : undefined
})
const showRaw = computed(() => props.rawData && tab.value === 'raw')

/** The document as Hypersona keeps it, laid out for reading when it is JSON. Read when the tab opens. */
const storedText = ref('')
// Read again once the server has it, and after each change is stored.
watch([showRaw, () => props.item.entity.resource, () => props.item.mark, todo], async ([open]) => {
  if (!open) return
  storedText.value = 'Reading…'
  const text = await props.stored().catch(() => undefined)
  if (text === undefined) {
    storedText.value = 'Not stored in Hypersona yet. It is saved as soon as Folio Tasks can reach it.'
    return
  }
  try {
    storedText.value = JSON.stringify(JSON.parse(text), null, 2)
  }
  catch {
    storedText.value = text
  }
}, { immediate: true })

/** The fields changed both here and elsewhere, with both values, for the side-by-side notice. */
const NAMES: Partial<Record<keyof Todo, string>> = { name: 'Name', due: 'Due', description: 'Note', starred: 'Star', actionStatus: 'Done', endTime: 'Done at' }
const clashes = computed(() => conflicting(props.item).map(field => ({
  field,
  label: NAMES[field] ?? field,
  theirs: shownValue(field, todo.value[field]),
  mine: shownValue(field, props.item.conflict?.mine[field]),
})))
const deletedHere = computed(() => props.item.conflict?.kind === 'delete')

function shownValue(field: keyof Todo, value: unknown): string {
  if (value === undefined || value === null || value === '') return 'None'
  if (field === 'due' && typeof value === 'string') return dueLong(value)
  if (field === 'actionStatus') return value === 'CompletedActionStatus' ? 'Done' : 'Not done'
  if (field === 'starred') return value === true ? 'Starred' : 'Not starred'
  return String(value)
}

function pickStatus(key: unknown) {
  const next = props.statuses.find(each => each.key === key)
  if (next !== undefined && next.key !== props.status?.key) emit('status', next)
}

function rename() {
  const next = name.value.trim()
  if (next === '') {
    name.value = todo.value.name
    return
  }
  if (next !== todo.value.name) emit('change', { name: next })
}

/** Opens the calendar on a click anywhere on the field. Chrome and Safari on a Mac open it only from its icon. */
function pickDate() {
  try {
    dateField.value?.showPicker?.()
  }
  catch {
    // The browser opens its own picker, or none: the field still takes typed dates.
  }
}

function setDue(event: Event) {
  emit('change', { due: dueFromInput((event.target as HTMLInputElement).value) })
}

function stepName(each: Item): string {
  return stepNames.value[each.key] ?? each.entity.data.name
}

/** Saves a step's typed name. An emptied name goes back to the one stored: deleting a step is its own button. */
function renameStep(each: Item) {
  const typed = stepNames.value[each.key]
  if (typed === undefined) return
  delete stepNames.value[each.key]
  const next = typed.trim()
  if (next !== '' && next !== each.entity.data.name) emit('step-rename', each, next)
}

/** A step is one line of text: a line break typed or pasted becomes a space. */
function typeStep(each: Item, event: Event) {
  const field = event.target as HTMLTextAreaElement
  if (field.value.includes('\n')) field.value = field.value.replace(/\s+/g, run => run.includes('\n') ? ' ' : run)
  stepNames.value[each.key] = field.value
  grow(field)
}

/** Enter saves the step's name, as in the to-do's name, instead of starting a new line. */
function endStep(event: KeyboardEvent) {
  if (event.isComposing) return
  event.preventDefault()
  ;(event.target as HTMLTextAreaElement).blur()
}

/** A step's name wraps as the text it replaced did: its field is as tall as its lines. */
function grow(field: HTMLTextAreaElement) {
  field.style.height = 'auto'
  field.style.height = `${field.scrollHeight}px`
}
const vGrow = { mounted: grow, updated: grow }

/** The words stay in the field when the step is not added, as for a to-do Hypersona has not taken yet. */
async function addStep() {
  const next = step.value.trim()
  if (next === '') return
  const { item, steps: { length } } = props
  emit('step', next)
  await nextTick()
  if (props.item.key === item.key && props.steps.length > length) step.value = ''
}

/** Bold, italic and bullets work on what is selected in the note, as in any editor. */
function format(what: NoteFormat) {
  note.value?.format?.(what)
}

/**
 * Closes the panel with what was typed kept. Esc and the phone's back button close it without a blur first (iOS does not
 * focus a tapped button), so the name and the note are saved here, while the panel still belongs to this to-do.
 */
function close() {
  rename()
  props.steps.forEach(renameStep)
  saveNote()
  emit('close')
}

function saveNote() {
  note.value?.save?.()
}

function changeNote(next: string) {
  emit('change', { description: next === '' ? undefined : next })
}

async function openPicker() {
  picking.value = true
  naming.value = false
  await nextTick()
  picker.value?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus()
}

function closePicker() {
  picking.value = false
  naming.value = false
  newList.value = ''
}

function moveTo(container: string | undefined) {
  closePicker()
  if (container !== props.listKey) emit('move', container)
}

async function startNewList() {
  naming.value = true
  await nextTick()
  newListField.value?.focus()
}

function moveToNewList() {
  const title = newList.value.trim()
  closePicker()
  if (title !== '') emit('move-new', title)
}

async function copy() {
  await navigator.clipboard?.writeText(storedText.value)
  copied.value = true
  setTimeout(() => copied.value = false, 2000)
}
</script>

<template>
  <aside class="detail" :class="{ wide }" aria-label="To-do" @keydown.esc="close">
    <header class="phone-bar">
      <button type="button" class="back" @click="close">
        <Icon name="back" :size="24" /> {{ backName }}
      </button>
    </header>

    <div class="card">
      <p class="detail-crumb">
        <span>{{ listName }}<template v-if="status"> · {{ status.name }}</template></span>
        <button type="button" class="expand" :aria-pressed="wide" :aria-label="wide ? 'Show beside the board' : 'Expand'" @click="wide = !wide">
          <Icon name="expand" :size="18" />
        </button>
        <button type="button" class="close" aria-label="Close" @click="close">
          <Icon name="close" :size="18" />
        </button>
      </p>
      <div class="detail-title">
        <button
          type="button"
          class="tick large"
          role="checkbox"
          :aria-checked="done"
          aria-label="Done"
          :disabled="disabled"
          @click="$emit('done', !done)"
        >
          <Icon v-if="done" name="tick" :size="18" />
        </button>
        <input
          v-model="name"
          class="title-field"
          aria-label="Name of the to-do"
          maxlength="500"
          :disabled="disabled"
          @blur="rename"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
        >
        <button
          type="button"
          class="star large"
          :class="{ on: todo.starred }"
          :aria-pressed="todo.starred === true"
          aria-label="Star"
          :disabled="disabled"
          @click="$emit('change', { starred: !todo.starred })"
        >
          <Icon name="star-row" :size="24" />
        </button>
      </div>

      <section v-if="item.conflict" class="conflict" aria-labelledby="conflict-title">
        <h3 id="conflict-title">
          Changed in two places
        </h3>
        <p v-if="deletedHere">
          You deleted this here, but another app changed it. Pick what to keep.
        </p>
        <p v-else>
          Another app changed this while you were editing. Pick the one to keep.
        </p>
        <div class="versions">
          <div class="version">
            <span class="version-label">Theirs · shown now</span>
            <dl>
              <template v-for="clash in clashes" :key="clash.field">
                <dt>{{ clash.label }}</dt>
                <dd>{{ clash.theirs }}</dd>
              </template>
            </dl>
            <button type="button" class="row-button" :disabled="disabled" @click="$emit('keep-theirs')">
              Keep theirs
            </button>
          </div>
          <div class="version mine">
            <span class="version-label">Yours</span>
            <dl>
              <template v-if="deletedHere">
                <dt>This to-do</dt>
                <dd>Deleted</dd>
              </template>
              <template v-for="clash in clashes" :key="clash.field">
                <dt>{{ clash.label }}</dt>
                <dd>{{ clash.mine }}</dd>
              </template>
            </dl>
            <button type="button" class="row-button primary" :disabled="disabled" @click="$emit('use-mine')">
              {{ deletedHere ? 'Delete it' : 'Use mine' }}
            </button>
          </div>
        </div>
      </section>

      <div v-if="rawData" class="tabs" role="tablist">
        <button type="button" role="tab" :aria-selected="tab === 'details'" @click="tab = 'details'">
          Details
        </button>
        <button type="button" role="tab" :aria-selected="tab === 'raw'" @click="tab = 'raw'">
          Raw data
        </button>
      </div>

      <div v-if="showRaw" class="raw">
        <p>
          This is the whole to-do, as kept in your {{ personaName }} persona. Any app or assistant you allow reads the
          same one. Folio Tasks keeps a copy on this device, so it opens at once.
        </p>
        <pre role="textbox" aria-readonly="true" aria-multiline="true" aria-label="The stored to-do" tabindex="0">{{ storedText }}</pre>
        <div class="raw-actions">
          <button type="button" @click="copy">
            {{ copied ? 'Copied' : 'Copy' }}
          </button>
          <a :href="`${issuer}/admin/kinds`" target="_blank" rel="noopener">Open in Hypersona</a>
        </div>
      </div>

      <div v-show="!showRaw" class="detail-body">
        <div v-if="status" class="field status-field">
          <Icon name="board" :size="20" />
          <span class="field-label">Status</span>
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <button type="button" class="field-value status-value" :aria-label="`Status: ${status.name}. Change the status`" :disabled="disabled">
                <span class="tag" :class="toneOf(status.color)">{{ status.name }}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" class="min-w-44">
              <DropdownMenuRadioGroup :model-value="status.key" @update:model-value="pickStatus">
                <DropdownMenuRadioItem v-for="each in statuses" :key="each.key" :value="each.key">
                  <span class="block size-2 rounded-full" :style="{ background: each.color ?? '#787774' }" />
                  {{ each.name }}
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div class="field">
          <Icon name="calendar" :size="20" />
          <span class="field-label">Due</span>
          <!--
            The date field lies over the label and takes the tap itself. Safari on iOS opens its date picker only for a
            tap on the field: it ignores showPicker() and focus() on a field that is hidden or that gets no pointer.
          -->
          <span class="field-value due" :class="{ unset: todo.due === undefined }">
            <span aria-hidden="true">{{ todo.due === undefined ? 'Add a due date' : dueLong(todo.due) }}</span>
            <input
              ref="dateField"
              type="date"
              class="date-field"
              aria-label="Due date"
              :value="dueToInput(todo.due)"
              :disabled="disabled"
              @click="pickDate"
              @change="setDue"
            >
          </span>
          <button v-if="todo.due !== undefined && !disabled" type="button" class="clear" aria-label="Take the due date off" @click="$emit('change', { due: undefined })">
            <Icon name="close" :size="16" />
          </button>
        </div>
        <div class="field list-field" :class="{ picking }">
          <Icon name="list" :size="20" />
          <span class="field-label">List</span>
          <button
            type="button"
            class="field-value list-value"
            aria-haspopup="dialog"
            :aria-expanded="picking"
            :aria-label="`List: ${listName}. Move to another list`"
            :disabled="disabled"
            @click="picking ? closePicker() : openPicker()"
          >
            {{ listName }}
            <Icon name="chevron-down" :size="16" />
          </button>
        </div>
        <div class="field tags-field">
          <Icon name="tag" :size="20" />
          <span class="field-label">Tags</span>
          <span class="field-value tags-value">
            <span v-for="each in tags" :key="each" class="tag green tag-chip">
              {{ each }}
              <button v-if="!disabled" type="button" :aria-label="`Take the tag ${each} off`" @click="removeTag(each)">
                <Icon name="close" :size="12" />
              </button>
            </span>
            <input
              v-model="tag"
              class="tag-field"
              aria-label="Add a tag"
              :placeholder="tags.length === 0 ? 'Add a tag' : ''"
              maxlength="64"
              :disabled="disabled"
              @keydown="onTagKey"
              @blur="addTag"
            >
          </span>
        </div>
        <div v-if="picking" class="picker-scrim" @click="closePicker" />
        <div
          v-if="picking"
          ref="picker"
          class="list-picker"
          role="dialog"
          aria-label="Move to"
          @keydown.esc.stop="closePicker"
        >
          <span class="grabber" aria-hidden="true" />
          <p class="picker-head">
            <span class="wide">Move to</span>
            <span class="narrow">Move “{{ todo.name }}” to</span>
          </p>
          <button type="button" class="option" :aria-current="listKey === undefined" @click="moveTo(undefined)">
            <span>Inbox</span><span v-if="listKey === undefined" class="here">Now here</span>
          </button>
          <button
            v-for="list in lists"
            :key="list.container"
            type="button"
            class="option"
            :aria-current="listKey === list.container"
            @click="moveTo(list.container)"
          >
            <span>{{ list.title }}</span><span v-if="listKey === list.container" class="here">Now here</span>
          </button>
          <hr>
          <form v-if="naming" class="option option-new" @submit.prevent="moveToNewList">
            <input ref="newListField" v-model="newList" aria-label="Name of the new list" placeholder="Name of the list" maxlength="200">
          </form>
          <button v-else type="button" class="option option-new" @click="startNewList">
            <Icon name="plus" :size="16" /> New list…
          </button>
          <button type="button" class="cancel" @click="closePicker">
            Cancel
          </button>
        </div>

        <section class="steps">
          <h3>
            Steps<template v-if="steps.length > 0">
              · {{ stepsDone }} of {{ steps.length }}
            </template>
          </h3>
          <ul>
            <li v-for="each in steps" :key="each.key" class="step" :class="{ done: isDone(each) }">
              <button
                type="button"
                class="tick small"
                role="checkbox"
                :aria-checked="isDone(each)"
                :aria-label="`Done: ${each.entity.data.name}`"
                :disabled="disabled"
                @click="$emit('step-done', each, !isDone(each))"
              >
                <Icon v-if="isDone(each)" name="tick" :size="14" />
              </button>
              <textarea
                v-grow
                class="step-name"
                rows="1"
                :value="stepName(each)"
                :aria-label="`Step: ${each.entity.data.name}`"
                maxlength="500"
                :disabled="disabled"
                @input="typeStep(each, $event)"
                @blur="renameStep(each)"
                @keydown.enter="endStep"
              />
              <button v-if="!disabled" type="button" class="clear" :aria-label="`Delete the step: ${each.entity.data.name}`" @click="$emit('step-remove', each)">
                <Icon name="close" :size="16" />
              </button>
            </li>
          </ul>
          <form class="step add-step" @submit.prevent="addStep">
            <span class="tick small ghost" />
            <input v-model="step" aria-label="Add a step" placeholder="Add a step…" maxlength="500" :disabled="disabled">
          </form>
        </section>

        <section class="note">
          <div class="note-head">
            <h3>Note</h3>
            <div class="tools">
              <button type="button" class="bold" aria-label="Bold" :disabled="disabled" @mousedown.prevent="format('bold')">
                B
              </button>
              <button type="button" class="italic" aria-label="Italic" :disabled="disabled" @mousedown.prevent="format('italic')">
                I
              </button>
              <button type="button" aria-label="Bulleted list" :disabled="disabled" @mousedown.prevent="format('bullets')">
                <Icon name="list" :size="16" />
              </button>
            </div>
          </div>
          <NoteEditor ref="note" :markdown="todo.description ?? ''" :disabled="disabled" @change="changeNote" />
        </section>
      </div>

      <footer class="detail-foot">
        <span>{{ addedLong(todo.dateCreated) }}<template v-if="saved"> · {{ saved }}</template></span>
        <button type="button" class="delete" aria-label="Delete this to-do" :disabled="disabled" @click="$emit('remove')">
          <Icon name="delete" :size="20" />
        </button>
      </footer>
    </div>
  </aside>
</template>
