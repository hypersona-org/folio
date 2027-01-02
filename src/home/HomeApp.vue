<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, useTemplateRef, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import type { Client, OAuthSession } from '@hypersona-org/sdk'
import { bearerFetch } from '@hypersona-org/sdk'
import Icon from '@/components/Icon.vue'
import { daysFromToday, dueLabel, dueLong } from '@/dates'
import { ownCover } from '@/docs/covers'
import type { LibraryOptions } from '@/docs/library'
import { Library, LostAccess } from '@/docs/library'
import type { LinkedTodo } from '@/docs/links'
import { INBOX, dueTodos } from '@/docs/links'
import PageList from '@/docs/PageList.vue'
import type { Page } from '@/docs/pages'
import { treeOf } from '@/docs/tree'
import { pictureLoader } from '@/docs/pictures'
import type { Config, Persona } from '@/session'
import type { Things } from '@/suite/find'
import FolioShell from '@/suite/FolioShell.vue'
import { HeldDeletes, heldKey, heldNames } from '@/suite/held'
import type { FolioPartId } from '@/suite/parts'
import { PATHS } from '@/suite/parts'
import { partHref, useSuite } from '@/suite/suite'
import { recents, shortcutLabel } from '@/suite/switcher'
import { firstWords, greeting } from './preview'
import './home.css'

// Home (round v326, screen 1.1): what is to do today and the pages and decks to go on with. It shows what the other
// parts keep and makes nothing of its own, so everything on it opens where it lives.

const props = defineProps<{
  config: Config
  session: OAuthSession
  client: Client
  persona: Persona
  /** Replaces `fetch`, for tests and the preview. */
  fetch?: typeof fetch
  /** Replaces where the device copies and the outbox are kept, for tests. */
  sync?: LibraryOptions['sync']
}>()
const suite = useSuite()

const library = new Library(props.client, {
  onLost: () => suite.lose(state.loaded),
  ...(props.sync === undefined ? {} : { sync: props.sync }),
})
const state = library.state
/** A page deleted in Docs just before the person came here: it stays away, and goes when Undo is over. */
const held = new HeldDeletes(heldKey('docs', props.persona.id), library.holder)
const gone = new Set([...heldNames(heldKey('tasks', props.persona.id)), ...heldNames(heldKey('slides', props.persona.id))])
let opening: Promise<unknown> = Promise.resolve()
suite.beforeDisconnect(() => held.owes ? held.finish(opening).then(() => library.flush()) : undefined)
suite.onDisconnect(() => {
  held.forget()
  return library.forget()
})

const problem = ref<string>()
function failed(error: unknown, what: string) {
  if (error instanceof LostAccess) {
    suite.lose(state.loaded)
    return
  }
  problem.value = `Could not ${what}. Try again.`
  console.error(error)
}

/** The day can change while Home is open: it is looked at again when the person comes back to it. */
const now = ref(new Date())
useEventListener(document, 'visibilitychange', () => { now.value = new Date() })

const phonePane = ref<'side' | 'main'>('main')
const shell = useTemplateRef<InstanceType<typeof FolioShell>>('shell')

/** The address of a part, or of one thing in it. */
function place(part: FolioPartId, id?: string): string {
  const base = partHref(props.config, part, props.persona) ?? PATHS[part]
  return id === undefined ? base : `${base}#${encodeURIComponent(id)}`
}
const pageLink = (page: Page) => place('docs', page.resource ?? page.key)

const SHOWN = 6
/** What the person ticked here stays, struck through, so a slip can be put right. */
const ticked = reactive(new Set<string>())
const todos = computed(() => state.todos.filter(todo => !gone.has(todo.id)))
const open = computed(() => dueTodos(todos.value, now.value))
const today = computed(() => {
  const done = todos.value.filter(todo => todo.done && ticked.has(todo.id))
  return [...open.value, ...done].sort((a, b) => (a.due ?? '').localeCompare(b.due ?? '') || a.name.localeCompare(b.name))
})
const listOf = (todo: LinkedTodo) => state.lists.find(list => list.container === todo.list)?.title ?? INBOX
const late = (todo: LinkedTodo) => !todo.done && todo.due !== undefined && daysFromToday(todo.due, now.value) < 0

async function tick(todo: LinkedTodo) {
  problem.value = undefined
  try {
    if (!todo.done) ticked.add(todo.id)
    library.setTodoDone(todo.id, !todo.done)
    const refused = await library.refusedTodo(todo.id)
    if (refused !== undefined) problem.value = `Could not change “${todo.name}”: ${refused}.`.replace(/\.\.$/, '.')
  }
  catch (error) {
    failed(error, 'tick the to-do')
  }
}

interface Card {
  id: string
  title: string
  href: string
  where: string
  kind: 'page' | 'deck'
  icon?: string
  cover?: string
  words?: string
}
const recentHere = recents('home')
const recentPages = recents('docs')
const lastOpenedFirst = <T>(things: readonly T[], address: (thing: T) => string) => recentHere.sort(things, address)
const byLastOpened = (pages: readonly Page[]) => recentPages.sort(pages, page => page.key)
const tree = computed(() => treeOf(state.pages))
const whereOf = (page: Page) => tree.value.above(page)?.title ?? state.folders.find(folder => folder.container === page.folder)?.title ?? 'Page'
const cards = computed<Card[]>(() => {
  // Pages opened before Home kept what was opened last come first, then the others by name.
  const pages = byLastOpened(state.pages).map(page => ({
    id: page.resource ?? page.key,
    title: page.title,
    href: pageLink(page),
    where: whereOf(page),
    kind: 'page' as const,
    icon: page.details.icon,
    cover: page.details.cover,
    words: firstWords(library.read(page).markdown),
  }))
  const decks = state.decks.filter(deck => !gone.has(deck.id)).map(deck => ({
    id: deck.id, title: deck.title, href: place('slides', deck.id), where: 'Slides', kind: 'deck' as const,
  }))
  return lastOpenedFirst<Card>([...pages, ...decks], card => card.id).slice(0, 8)
})

/** The person's own pictures, by the address the page stores, read with the app's token. Folio's covers come from this site. */
const covers = reactive<Record<string, string | undefined>>({})
const coverOf = (cover: string) => ownCover(cover) ?? covers[cover]
const pictures = pictureLoader(bearerFetch(props.session, props.config.issuer, props.fetch), props.config.issuer)
watch(cards, (list) => {
  for (const { cover } of list) {
    if (cover === undefined || cover in covers || ownCover(cover) !== undefined) continue
    covers[cover] = undefined
    void pictures.load(cover).then((url) => { covers[cover] = url })
  }
}, { immediate: true })

/** What Find looks through: all of it, without what was just deleted elsewhere. */
const things = computed<Things>(() => ({
  folders: state.folders, pages: state.pages, todos: todos.value, lists: state.lists,
  decks: state.decks.filter(deck => !gone.has(deck.id)), text: id => library.text(id),
}))

onMounted(async () => {
  try {
    opening = library.open()
    void held.resume(opening)
    await opening
  }
  catch (error) {
    failed(error, 'read your pages')
  }
})
onBeforeUnmount(() => {
  held.close()
  library.close()
  pictures.close()
})
</script>

<template>
  <FolioShell ref="shell" v-model:phone-pane="phonePane" :things="things" :offline="state.offline" :due="open.length">
    <template #pages>
      <PageList :folders="state.folders" :pages="state.pages" :home="state.home" :link="pageLink" />
    </template>

    <main class="home">
      <h1>{{ greeting(now) }}</h1>
      <p class="home-date">
        {{ dueLong(now.toISOString(), now) }}
      </p>

      <div class="home-find">
        <button type="button" class="home-search" :disabled="suite.lost" aria-haspopup="dialog" @click="shell?.search()">
          <Icon name="search" />
          <span>Find anything</span>
          <kbd aria-hidden="true">{{ shortcutLabel() }}</kbd>
        </button>
        <a class="home-new" :href="place('docs', 'new')"><Icon name="plus" :size="16" />New page</a>
      </div>

      <p v-if="problem" class="home-problem" role="alert">
        {{ problem }}
      </p>

      <section class="home-todos" aria-labelledby="home-todos">
        <h2 id="home-todos">
          <a :href="place('tasks')">To do<Icon name="arrow-right" :size="15" /></a>
        </h2>
        <ul v-if="today.length > 0">
          <li v-for="todo in today.slice(0, SHOWN)" :key="todo.id" :class="{ done: todo.done }">
            <button type="button" class="home-tick" role="checkbox" :aria-checked="todo.done" :aria-label="`Done: ${todo.name}`" :disabled="suite.lost" @click="tick(todo)">
              <Icon v-if="todo.done" name="tick" :size="14" />
            </button>
            <a :href="place('tasks', todo.list)">{{ todo.name }}</a>
            <span class="home-from" :class="{ late: late(todo) }">{{ late(todo) ? dueLabel(todo.due!, now) : listOf(todo) }}</span>
          </li>
        </ul>
        <p v-else-if="state.linksRead" class="home-nothing">
          Nothing for today.
        </p>
        <ul v-else aria-hidden="true">
          <li v-for="width in [210, 160, 190]" :key="width">
            <span class="home-tick" /><span class="home-bar" :style="{ width: `${width}px` }" />
          </li>
        </ul>
        <a v-if="today.length > SHOWN" class="home-more" :href="place('tasks')">{{ today.length - SHOWN }} more</a>
      </section>

      <h2>Go on with</h2>
      <section v-if="cards.length > 0" class="home-cards" aria-label="Go on with">
        <a v-for="card in cards" :key="card.id" class="home-card" :href="card.href">
          <span class="home-cover" :class="{ 'is-deck': card.kind === 'deck' }">
            <img v-if="card.cover && coverOf(card.cover)" :src="coverOf(card.cover)" alt="">
            <span v-else-if="card.kind === 'deck'" class="home-slide">{{ card.title }}</span>
            <span v-else class="home-words">{{ card.words }}</span>
          </span>
          <span v-if="card.icon" class="home-icon" aria-hidden="true">{{ card.icon }}</span>
          <b>{{ card.title }}</b>
          <small>{{ card.where }}</small>
        </a>
      </section>
      <p v-else-if="state.loaded" class="home-nothing">
        Your pages and slides stand here once you have some. <a :href="place('docs', 'new')">Start with a page</a>
      </p>
      <section v-else class="home-cards" aria-hidden="true">
        <span v-for="n in 4" :key="n" class="home-card"><span class="home-cover" /></span>
      </section>
    </main>
  </FolioShell>
</template>
