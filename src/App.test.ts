import type { VueWrapper } from '@vue/test-utils'
import { config, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EditorView } from '@milkdown/kit/prose/view'
import { DragDropProvider } from '@dnd-kit/vue'
import { OAuthSession } from '@hypersona-org/sdk'
import App from './App.vue'
import NoteEditor from './components/NoteEditor.vue'
import { HOME } from './notebook'
import DropColumn from './tasks/DropColumn.vue'
import TodoCard from './tasks/TodoCard.vue'
import { WRITERS_KEY } from './tasks/writers'
import { basesKey } from './docs/bases'
import { leftKey } from './docs/left'
import { linesKey } from './docs/lines'
import { openCopies } from './suite/copies'
import { COPIES, Device } from './suite/device'
import { UNDO_FOR, heldKey } from './suite/held'
import { turn } from './suite/night'
import { BASE, ORIGIN, PERSONA, Server, until } from './test/server'
import { FOLIO_PURPOSE, folioAccess, memoriesAccess } from './suite/parts'

/** What Hypersona calls a request for kinds of a persona, as its metadata lists it. */
const PERSONA_DATA = 'https://hypersona.org/ns/rar#persona-data'

const PARTS = { tasks: ORIGIN, docs: `${ORIGIN}/docs`, slides: `${ORIGIN}/slides`, chronicle: 'https://chronicle.example' }

let server: Server
let app: VueWrapper | undefined

function address(href: string) {
  (window as unknown as { happyDOM: { setURL: (url: string) => void } }).happyDOM.setURL(href)
}

function open(refreshMs = 0, go: (href: string) => void = () => {}): VueWrapper {
  app?.unmount()
  app = mount(App, { props: { fetch: server.fetch, store: server.store, remember: server.remember, go, refreshMs, sync: server.sync }, attachTo: document.body })
  return app
}

/** Goes through Connect the way a person does, with the fixture standing in for Hypersona's screens. */
async function connected(refreshMs = 0): Promise<VueWrapper> {
  let sent = ''
  const welcome = open(0, href => sent = href)
  await until(() => welcome.find('.welcome').exists(), 'the welcome screen')
  await welcome.get('button.connect').trigger('click')
  await until(() => sent !== '', 'the trip to Hypersona')
  address(server.op.authorize(sent))
  const board = open(refreshMs)
  await until(() => board.find('.board:not(.skeleton)').exists(), 'the to-dos')
  return board
}

/** Where the app remembers its to-dos and statuses live. */
const homes = () => [...server.remembered.keys()].filter(key => key !== 'folio.device')

/** Holds requests until it opens. */
function gate() {
  let open!: () => void
  let used = false
  const opened = new Promise<void>(resolve => open = resolve)
  return {
    open,
    used: () => used,
    wait: () => {
      used = true
      return opened
    },
  }
}

async function add(board: VueWrapper, name: string) {
  await board.get('.add-bar input').setValue(name)
  await board.get('.add-bar').trigger('submit')
  await until(() => board.findAll('.todo-row .row-title').some(row => row.text() === name), `the to-do ${name}`)
}

/** What Find shows for what is typed in it: the name of each row. */
async function inFind(typed: string): Promise<string[]> {
  if (document.body.querySelector('.switcher') === null) {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
    await flushPromises()
  }
  const field = document.body.querySelector<HTMLInputElement>('.switcher input')!
  field.value = typed
  field.dispatchEvent(new Event('input'))
  await flushPromises()
  return [...document.body.querySelectorAll('.switcher [role="option"]')].map(row => row.getAttribute('aria-label')!)
}

/** The note's editor, once its chunk is there. */
async function note(board: VueWrapper): Promise<EditorView> {
  const editor = () => board.findComponent(NoteEditor)
  await until(() => editor().exists() && (editor().vm as unknown as { view: () => EditorView | undefined }).view() !== undefined, 'the note editor')
  return (editor().vm as unknown as { view: () => EditorView }).view()
}

const row = (board: VueWrapper, name: string) => board.findAll('.todo-row').find(each => each.get('.row-title').text() === name)!
/** A name without the little picture of a list in front of it. */
const plain = (text: string) => text.trim().replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '')
const heading = (board: VueWrapper) => plain(board.get('.todos h1').text())

/** Picks a line of one of the menus above the to-dos, or of the lists on a to-do. */
async function pick(board: VueWrapper, menu: '.list-pick' | '.when-pick' | '.show-pick' | '.list-value', line: string) {
  await board.get(menu).trigger('click')
  const found = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')].find(each => plain(each.textContent) === line)
  await until(() => found() !== undefined, `${line} in the menu`)
  found()!.click()
  await until(() => found() === undefined, 'the menu to close')
}

const names = (board: VueWrapper) => board.findAll('.todo-row .row-title').map(each => each.text())

beforeEach(() => {
  window.sessionStorage.clear()
  server = new Server()
  // Most of these tests are about the to-dos; Folio's root is Home.
  address(`${ORIGIN}/tasks`)
  // These tests drive the List view; the Board view has tests of its own below.
  window.localStorage.setItem('folio.tasks.view', 'list')
})

afterEach(() => {
  app?.unmount()
  app = undefined
  // A page that a test forgets to close would answer for the next one.
  expect(openCopies()).toEqual([])
  window.localStorage.removeItem(`folio-tasks-held:${PERSONA}`)
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/**
 * Ends a drag of the named card over the named column, as the drag and drop library reports it. The pointer and
 * keyboard handling is the library's own and runs in the browser scenarios (e2e/apps/tests/tasks.spec.js).
 */
async function dropCard(board: VueWrapper, name: string, status: string) {
  const card = board.findAllComponents(TodoCard).find(each => each.get('.card-title').text() === name)!
  const over = board.findAllComponents(DropColumn).find(each => each.attributes('aria-label') === status)!
  board.getComponent(DragDropProvider).vm.$emit('dragEnd', {
    canceled: false,
    operation: { source: { id: card.props('item').key }, target: { id: over.props('id') } },
  })
  await flushPromises()
}

describe('Connect', () => {
  it('shows Folio’s home to someone who is not connected, with each app below the picture', async () => {
    address(`${ORIGIN}/`)
    const welcome = open()
    await until(() => welcome.find('.welcome').exists())
    expect(welcome.get('h1').text()).toBe('Your work, in a place you own.')
    expect(welcome.findAll('.so-app h2').map(title => title.text())).toEqual([
      'Your to-dos, on a board you own.', 'Your writing, in a place you own.', 'Your decks, in a place you own.',
    ])
    expect(document.title).toBe('Folio')
    expect(welcome.get('button.connect').text()).toBe('Connect with Hypersona')
    expect(welcome.find('.so-note').exists()).toBe(false)
  })

  it('shows Folio’s home at /memories, which has no welcome of its own', async () => {
    address(`${ORIGIN}/memories`)
    const welcome = open()
    await until(() => welcome.find('.welcome').exists())
    expect(welcome.get('h1').text()).toBe('Your work, in a place you own.')
    expect(document.title).toBe('Folio Memories')
  })

  it('shows Tasks’ own welcome at /tasks', async () => {
    address(`${ORIGIN}/tasks`)
    const welcome = open()
    await until(() => welcome.find('.welcome').exists())
    expect(welcome.get('h1').text()).toBe('Your to-dos, on a board you own.')
    expect(welcome.find('.so-apps').exists()).toBe(false)
    expect(welcome.get('button.connect').text()).toBe('Connect with Hypersona')
    expect(welcome.find('.so-note').exists()).toBe(false)
  })

  it('asks Hypersona for the kinds of all of Folio at once, with one purpose, and for both sharing questions, in a pushed request', async () => {
    let sent = ''
    const welcome = open(0, href => sent = href)
    await until(() => welcome.find('.welcome').exists())
    await welcome.get('button.connect').trigger('click')
    await until(() => sent !== '')
    const params = new URL(sent).searchParams
    expect([...params.keys()].sort()).toEqual(['client_id', 'request_uri'])
    expect(params.get('client_id')).toBe(`${ORIGIN}/client.json`)
    const pushed = server.op.pushed.get(params.get('request_uri')!)!
    expect(pushed.get('redirect_uri')).toBe(`${ORIGIN}/`)
    const details = JSON.parse(pushed.get('authorization_details')!) as { type: string, datatypes: string[], actions: string[], purpose: string }[]
    expect(details).toEqual(folioAccess().map(ask => ({ type: PERSONA_DATA, ...ask, shared_with_me: true, share_recipients: true })))
    // Hypersona refuses a request whose details name more than one purpose (AuthorizationDetails).
    expect(new Set(details.map(detail => detail.purpose))).toEqual(new Set([FOLIO_PURPOSE]))
    const kinds = details.flatMap(detail => detail.datatypes)
    expect(new Set(kinds).size).toBe(kinds.length)
    expect(kinds).toEqual(expect.arrayContaining([
      'https://hypersona.org/shapehub/todo@1.4.0#Todo',
      'https://hypersona.org/shapehub/todo@1.4.0#Status',
      'https://hypersona.org/shapehub/docs@1.0.0#Document',
      'https://hypersona.org/shapehub/docs@1.0.0#Deck',
    ]))
    // Memories are sensitive, and an approval page takes all or nothing: only the Memories page asks for them.
    expect(kinds.filter(kind => kind.includes('/notes@'))).toEqual([])
    const todo = details.find(detail => detail.datatypes.includes('https://hypersona.org/shapehub/todo@1.4.0#Todo'))!
    expect(todo.actions).toEqual(['read', 'create', 'modify', 'delete'])
  })

  it('shows the board with placeholder rows while the connection finishes', async () => {
    let sent = ''
    const welcome = open(0, href => sent = href)
    await until(() => welcome.find('.welcome').exists())
    await welcome.get('button.connect').trigger('click')
    await until(() => sent !== '')
    address(server.op.authorize(sent))
    const board = open()
    expect(board.get('.skeleton').attributes('aria-label')).toBe('Opening Folio Tasks')
    expect(board.findAll('.skeleton .placeholder-row')).toHaveLength(6)
    await until(() => board.find('.board:not(.skeleton)').exists(), 'the to-dos')
    expect(board.find('.skeleton').exists()).toBe(false)
  })

  it('opens the to-dos after Connect, names the persona and takes the code out of the address', async () => {
    const board = await connected()
    expect(window.location.search).toBe('')
    expect(board.get('.persona-switch-name').text()).toBe('Personal')
    expect(board.get('.persona-switch-state').text()).toBe('Persona')
    expect(heading(board)).toBe('To-dos')
    expect(board.get('.empty h2').text()).toBe('No to-dos yet')
  })

  it('stays connected when the page is loaded again', async () => {
    await connected()
    const again = open()
    await until(() => again.find('.board:not(.skeleton)').exists())
    expect(again.get('.persona-switch-name').text()).toBe('Personal')
  })

  it('says so when the person did not grant access', async () => {
    let sent = ''
    const welcome = open(0, href => sent = href)
    await until(() => welcome.find('.welcome').exists())
    await welcome.get('button.connect').trigger('click')
    await until(() => sent !== '')
    const state = server.op.pushed.get(new URL(sent).searchParams.get('request_uri')!)!.get('state')
    address(`${ORIGIN}/?error=access_denied&state=${state}`)
    const back = open()
    await until(() => back.find('.so-note').exists())
    expect(back.get('.so-note').text()).toBe('Access wasn’t granted. Connect again when you’re ready.')
  })

  it('asks for memories alone from the Memories page, and stays connected after a no', async () => {
    const board = await connected()
    board.unmount()
    let allowed = false
    const fetch: typeof globalThis.fetch = async (input, init) => {
      const search = String(input instanceof Request ? input.url : input).endsWith('/types/search')
      return search && !allowed && String(init?.body).includes('#Memory') ? new Response(null, { status: 404 }) : server.fetch(input, init)
    }
    const memories = (go: (href: string) => void = () => {}) => {
      app?.unmount()
      app = mount(App, { props: { fetch, store: server.store, remember: server.remember, go, refreshMs: 0, sync: server.sync }, attachTo: document.body })
      return app
    }
    const ask = async () => {
      let sent = ''
      address(`${ORIGIN}/memories`)
      const page = memories(href => sent = href)
      await until(() => page.find('.mem-go').exists(), 'the ask card')
      await page.get('.mem-go').trigger('click')
      await until(() => sent !== '', 'the trip to Hypersona')
      return sent
    }

    const first = await ask()
    const pushed = server.op.pushed.get(new URL(first).searchParams.get('request_uri')!)!
    expect(JSON.parse(pushed.get('authorization_details')!)).toEqual(memoriesAccess().map(each => ({ type: PERSONA_DATA, ...each })))
    expect(pushed.get('login_hint')).toBe(`${BASE}/p/${PERSONA}/storage`)

    address(`${ORIGIN}/?error=access_denied&state=${pushed.get('state')}`)
    const no = memories()
    await until(() => no.find('.mem-go').exists(), 'the ask card after a no')
    expect(window.location.pathname).toBe('/memories')

    const second = await ask()
    allowed = true
    address(server.op.authorize(second))
    const yes = memories()
    await until(() => yes.find('.mem').exists() && !yes.find('.mem-note').exists() && yes.text().includes('Nothing remembered yet'), 'the memories')
    expect(window.location.pathname).toBe('/memories')
  })

  it('asks for the rest of Folio first when the person picked another persona for memories', async () => {
    const board = await connected()
    board.unmount()
    let sent = ''
    let allowed = false
    const memories = () => {
      app?.unmount()
      const fetch: typeof globalThis.fetch = async (input, init) => {
        const search = String(input instanceof Request ? input.url : input).endsWith('/types/search')
        return search && !allowed && String(init?.body).includes('#Memory') ? new Response(null, { status: 404 }) : server.fetch(input, init)
      }
      app = mount(App, { props: { fetch, store: server.store, remember: server.remember, go: (href: string) => sent = href, refreshMs: 0, sync: server.sync }, attachTo: document.body })
      return app
    }
    address(`${ORIGIN}/memories`)
    const page = memories()
    await until(() => page.find('.mem-go').exists(), 'the ask card')
    await page.get('.mem-go').trigger('click')
    await until(() => sent !== '', 'the trip to Hypersona')

    server.pick('persona-work', 'Work')
    allowed = true
    address(server.op.authorize(sent))
    const back = memories()
    await until(() => back.find('.so-note').exists(), 'the page before Connect')
    expect(back.get('.so-note').text()).toBe('You picked Work for your memories. Connect Folio to Work to carry on.')
    expect(back.find('.mem').exists()).toBe(false)

    // Another part, opened later, says the same instead of failing on what it may not read.
    address(`${ORIGIN}/tasks`)
    const tasks = memories()
    await until(() => tasks.find('.so-note').exists(), 'the page before Connect, for Tasks')
    expect(tasks.get('.so-note').text()).toContain('You picked Work for your memories.')

    sent = ''
    await tasks.get('button.connect').trigger('click')
    await until(() => sent !== '', 'the second trip to Hypersona')
    const pushed = server.op.pushed.get(new URL(sent).searchParams.get('request_uri')!)!
    expect(pushed.get('login_hint')).toBe(`${BASE}/p/persona-work/storage`)
    expect(JSON.parse(pushed.get('authorization_details')!)).toEqual(folioAccess().map(each => ({ type: PERSONA_DATA, ...each, shared_with_me: true, share_recipients: true })))

    address(server.op.authorize(sent))
    const done = memories()
    // The fixture keeps no storage for Work, so this looks at what Tasks asks for once it opens there.
    const opened = `GET ${BASE}/p/persona-work/storage`
    expect(server.sent).not.toContain(opened)
    await until(() => server.sent.includes(opened), 'Tasks opening in Work')
    expect(done.text()).not.toContain('You picked Work')
  })

  it('says what went wrong when it cannot start', async () => {
    const broken = mount(App, { props: { fetch: async () => new Response('{}'), store: server.store, remember: server.remember, refreshMs: 0 } })
    await until(() => broken.find('.so-note').exists())
    expect(broken.get('.so-note').text()).toContain('That didn’t work: This copy of Folio is not set up')
    broken.unmount()
  })
})

describe('To-dos', () => {
  it('keeps a to-do in the persona, in the container of the app', async () => {
    const board = await connected()
    await add(board, 'Oat milk')
    const root = server.op.storage.root
    const home = (await server.children(root)).find(child => child.type.includes('Container'))!
    // The row shows at once; the to-do reaches the server a moment later.
    const stored = await vi.waitFor(async () => {
      const documents = (await server.children(home.id)).filter(child => !child.type.includes('Container'))
      expect(documents).toHaveLength(1)
      return documents
    })
    const document = JSON.parse(server.op.storage.resources.get(stored[0]!.id)!.body)
    expect(document).toMatchObject({ '@type': 'Todo', 'name': 'Oat milk', 'actionStatus': 'PotentialActionStatus' })
    expect(board.findAll('.list-item')[0]!.get('.list-count').text()).toBe('1')
    expect(HOME).toBe('To-dos')
  })

  it('ticks a to-do off and brings it back from the Done line', async () => {
    const board = await connected()
    await add(board, 'Lemons')
    await add(board, 'Coffee beans')
    await row(board, 'Lemons').get('.tick').trigger('click')
    await until(() => board.find('.completed').exists())
    expect(names(board)).toEqual(['Coffee beans'])
    expect(board.get('.completed').text()).toContain('Done')
    expect(board.get('.completed-count').text()).toBe('1')
    await board.get('.completed').trigger('click')
    expect(names(board)).toEqual(['Coffee beans', 'Lemons'])
    expect(row(board, 'Lemons').classes()).toContain('done')
    await row(board, 'Lemons').get('.tick').trigger('click')
    await until(() => !board.find('.completed').exists())
    expect(names(board)).toEqual(['Coffee beans', 'Lemons'])
  })

  it('stars a to-do and shows only the starred ones', async () => {
    const board = await connected()
    await add(board, 'Coffee beans')
    await row(board, 'Coffee beans').get('.star').trigger('click')
    await until(() => row(board, 'Coffee beans').get('.star').classes().includes('on'))
    await add(board, 'Olive oil')
    await pick(board, '.show-pick', 'Starred')
    expect(names(board)).toEqual(['Coffee beans'])
    expect(board.get('.show-pick').text()).toBe('Starred')
    await add(board, 'Lemons')
    expect(row(board, 'Lemons').get('.star').classes()).toContain('on')
    await board.get('.view-clear').trigger('click')
    expect(names(board).sort()).toEqual(['Coffee beans', 'Lemons', 'Olive oil'])
    expect(board.find('.view-clear').exists()).toBe(false)
  })

  it('makes a list and keeps its to-dos apart from the Inbox', async () => {
    const board = await connected()
    await add(board, 'In the inbox')
    await board.get('.new-list').trigger('click')
    await board.get('.new-list-form input').setValue('Groceries')
    await board.get('.new-list-form').trigger('submit')
    await until(() => heading(board) === 'Groceries')
    expect(names(board)).toEqual([])
    await add(board, 'Fresh basil for Sunday')
    const lists = board.findAll('.lists')[1]!.findAll('.list-item')
    expect(lists.map(list => list.text())).toEqual(['🛒Groceries1'])
    await board.findAll('.list-item')[0]!.trigger('click')
    expect(names(board)).toEqual(['In the inbox'])

    const again = open()
    await until(() => again.findAll('.lists')[1]?.findAll('.list-item').length === 1)
    await again.findAll('.lists')[1]!.get('.list-item').trigger('click')
    expect(names(again)).toEqual(['Fresh basil for Sunday'])
  })

  it('shares a list made in this visit, from the top bar and from the phone menu, by its stored address', async () => {
    const board = await connected()
    await board.get('.new-list').trigger('click')
    await board.get('.new-list-form input').setValue('Garden tasks')
    await board.get('.new-list-form').trigger('submit')
    await until(() => heading(board) === 'Garden tasks')
    await until(() => board.find('.share-button:not([disabled])').exists(), 'Share to be on')
    await board.get('.phone-bar button[aria-label="More"]').trigger('click')
    const share = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(each => each.textContent.trim() === 'Share')
    await until(() => share() !== undefined, 'Share in the menu')
    expect(board.get('.share-button').attributes('disabled')).toBeUndefined()
    expect(share()!.getAttribute('aria-disabled')).not.toBe('true')
  })

  it('comes back from Hypersona\'s share page to the part and the thing the share started from', async () => {
    await connected()
    sessionStorage.setItem('folio.share', JSON.stringify({ state: 's1', to: '@sam', place: '/slides#deck' }))
    address(`${ORIGIN}/?outcome=cancelled&state=s1&iss=${encodeURIComponent(BASE)}`)
    const app = open()
    await until(() => window.location.pathname === '/slides' && app.find('.part-slides').exists(), 'Slides again')
    await until(() => window.location.search === '', 'the answer taken out of the address')
    expect(window.location.hash).toBe('#deck')
    expect(sessionStorage.getItem('folio.share')).toBeNull()
  })

  it('drops an empty list name', async () => {
    const board = await connected()
    await board.get('.new-list').trigger('click')
    await board.get('.new-list-form').trigger('submit')
    expect(board.find('.new-list-form').exists()).toBe(false)
    expect(board.findAll('.lists')[1]!.findAll('.list-item')).toHaveLength(0)
  })

  it('reads the day at the end of the line, says it before it is added, and leaves it in the name when asked', async () => {
    const board = await connected()
    await board.get('.add-bar input').setValue('Call the plumber today')
    expect(board.get('.add-day').text()).toBe('Today')
    await board.get('.add-bar').trigger('submit')
    await until(() => names(board).includes('Call the plumber'), 'the to-do without its day')
    expect(row(board, 'Call the plumber').get('.row-when').text()).toBe('Today')
    expect(board.get('.bucket.today').findAll('.row-title').map(each => each.text())).toEqual(['Call the plumber'])

    await board.get('.add-bar input').setValue('Finish the crossword today')
    await board.get('.add-day').trigger('click')
    expect(board.find('.add-day').exists()).toBe(false)
    await board.get('.add-bar').trigger('submit')
    await until(() => names(board).includes('Finish the crossword today'), 'the name as it was typed')
    expect(row(board, 'Finish the crossword today').find('.row-when').exists()).toBe(false)
  })

  it('shows what is due today or this week, and gives a to-do added there that day', async () => {
    const board = await connected()
    await add(board, 'Some day')
    await pick(board, '.when-pick', 'Up to today')
    expect(names(board)).toEqual([])
    await add(board, 'Call the plumber')
    expect(row(board, 'Call the plumber').get('.row-when').text()).toBe('Today')
    await pick(board, '.when-pick', 'This week')
    expect(names(board)).toEqual(['Call the plumber'])
    await board.get('.view-clear').trigger('click')
    expect(names(board)).toEqual(['Call the plumber', 'Some day'])
  })

  it('opens the choice of days when what is added is for a later day', async () => {
    const board = await connected()
    await pick(board, '.when-pick', 'Up to today')
    await board.get('.add-bar input').setValue('Mend the gate tomorrow')
    await board.get('.add-bar').trigger('submit')
    await until(() => names(board).includes('Mend the gate'), 'the to-do for tomorrow')
    expect(board.find('.view-clear').exists()).toBe(false)
  })

  it('shows the to-dos of every list at first, each with its list, and one list from the menu', async () => {
    const board = await connected()
    await add(board, 'In the inbox')
    await board.get('.new-list').trigger('click')
    await board.get('.new-list-form input').setValue('Groceries')
    await board.get('.new-list-form').trigger('submit')
    await until(() => heading(board) === 'Groceries')
    await add(board, 'Lemons')
    expect(row(board, 'Lemons').find('.from-list').exists()).toBe(false)
    await pick(board, '.list-pick', 'All lists')
    expect(heading(board)).toBe('To-dos')
    expect(names(board).sort()).toEqual(['In the inbox', 'Lemons'])
    expect(row(board, 'Lemons').text()).toContain('Groceries')
    await pick(board, '.list-pick', 'Inbox')
    expect(names(board)).toEqual(['In the inbox'])
    // The place itself in the sidebar goes back to all of them.
    await board.findAll('.folio-side .folio-nav').find(each => each.text().startsWith('To-dos'))!.trigger('click')
    expect(heading(board)).toBe('To-dos')
  })
})

describe('One to-do', () => {
  async function opened(): Promise<VueWrapper> {
    const board = await connected()
    await add(board, 'Fresh basil for Sunday')
    await row(board, 'Fresh basil for Sunday').get('.row-main').trigger('click')
    await until(() => board.find('.detail').exists())
    return board
  }

  it('opens with its name, list and when it was added', async () => {
    const board = await opened()
    expect((board.get('.title-field').element as HTMLInputElement).value).toBe('Fresh basil for Sunday')
    expect(board.get('.detail').attributes()).toMatchObject({ 'role': 'dialog', 'aria-label': 'To-do' })
    expect(board.findAll('.detail-facts dt').map(each => each.text())).toEqual(['When', 'State', 'List', 'Tags'])
    expect(board.get('.detail-day').text()).toBe('Other')
    expect(board.get('.detail-state[aria-pressed="true"]').text()).toBe('Not started')
    expect(plain(board.get('.list-value').text())).toBe('Inbox')
    expect(board.get('.tag-field').attributes('placeholder')).toBe('Add a tag')
    expect(board.get('.detail-foot').text()).toMatch(/^Added today at \d\d:\d\d( · Saved)?$/)
    expect(row(board, 'Fresh basil for Sunday').classes()).toContain('current')
    expect(board.find('.detail-tabs').exists()).toBe(false)
  })

  it('renames, sets a due date and takes it off again', async () => {
    const board = await opened()
    await board.get('.title-field').setValue('Basil')
    await board.get('.title-field').trigger('blur')
    await until(() => names(board).includes('Basil'))
    await board.get('.title-field').setValue('  ')
    await board.get('.title-field').trigger('blur')
    expect((board.get('.title-field').element as HTMLInputElement).value).toBe('Basil')

    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const value = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`
    await board.get('.date-field').trigger('click')
    await board.get('.date-field').setValue(value)
    await until(() => row(board, 'Basil').find('.row-when').exists())
    expect(row(board, 'Basil').get('.row-when').text()).toBe('Tomorrow')
    await board.get('.detail-no-day').trigger('click')
    await until(() => !row(board, 'Basil').find('.row-when').exists())
  })

  it('follows a new name from another device until the person types in it', async () => {
    const board = await connected(20)
    const home = (await server.children(server.op.storage.root)).find(child => child.type.includes('Container'))!
    const todo = server.addFromElsewhere(home.id, 'Call Anna')
    const stored = () => (JSON.parse(String(server.op.storage.resources.get(todo)!.body)) as { name: string }).name
    const elsewhere = (name: string) => server.op.storage.update(todo, JSON.stringify({ ...JSON.parse(String(server.op.storage.resources.get(todo)!.body)), name }))
    await until(() => names(board).includes('Call Anna'), 'the to-do')
    await row(board, 'Call Anna').get('.row-main').trigger('click')
    const field = () => board.get('.title-field')
    const shown = () => (field().element as HTMLTextAreaElement).value

    elsewhere('Call Anna about the shed')
    await until(() => shown() === 'Call Anna about the shed', 'the new name in the card')
    await board.get('.detail').trigger('keydown', { key: 'Escape' })
    await until(() => !board.find('.detail').exists(), 'the card closed')
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(stored()).toBe('Call Anna about the shed')

    // Saved by the person with a space too many, the field still follows what comes after.
    await row(board, 'Call Anna about the shed').get('.row-main').trigger('click')
    await field().setValue('Visit Anna ')
    await field().trigger('blur')
    await until(() => stored() === 'Visit Anna', 'the name the person gave')
    elsewhere('Visit Anna in May')
    await until(() => shown() === 'Visit Anna in May', 'the next name')

    // What the person is typing stays, and is what closing the card keeps.
    await field().setValue('Write to Anna')
    elsewhere('Visit Anna in June')
    await until(() => names(board).includes('Visit Anna in June'), 'the name behind the card')
    expect(shown()).toBe('Write to Anna')
    await board.get('.detail').trigger('keydown', { key: 'Escape' })
    await until(() => stored() === 'Write to Anna', 'what was typed')
  })

  it('has a button for the days and the states a to-do is mostly given', async () => {
    const board = await opened()
    const pressed = () => board.findAll('.detail-pill[aria-pressed="true"]').map(each => each.text())
    const press = (name: string) => board.findAll('.detail-pill').find(each => each.text() === name)!.trigger('click')
    expect(pressed()).toEqual(['Not started'])
    await press('Tomorrow')
    await until(() => pressed().includes('Tomorrow'), 'the day')
    expect(row(board, 'Fresh basil for Sunday').get('.row-when').text()).toBe('Tomorrow')
    await press('Today')
    await press('Waiting')
    await until(() => pressed().join() === 'Today,Waiting', 'another day and state')
    await press('Done')
    await until(() => board.get('.detail .tick').attributes('aria-checked') === 'true', 'done')
    // Another day than the three stands on the button of the calendar.
    await board.get('.date-field').setValue('2020-02-03')
    await until(() => board.get('.detail-day').classes().includes('on'), 'the other day')
    expect(board.get('.detail-day').text()).toBe('3 February 2020')
    expect(pressed()).toEqual(['Done'])
  })

  it('gives a to-do tags, each once, and takes one off again', async () => {
    const board = await opened()
    const chips = () => board.findAll('.tag-chip').map(chip => chip.text())
    const field = board.get('.tag-field')
    await field.setValue(' Bed 1 ')
    await field.trigger('keydown', { key: 'Enter' })
    await until(() => chips().length === 1)
    expect(chips()).toEqual(['Bed 1'])
    expect((field.element as HTMLInputElement).value).toBe('')
    // The same tag in other capitals is not a second tag; a comma ends a tag as Enter does.
    await field.setValue('bed 1')
    await field.trigger('keydown', { key: ',' })
    await field.setValue('Errand')
    await field.trigger('keydown', { key: ',' })
    await until(() => chips().length === 2)
    expect(chips()).toEqual(['Bed 1', 'Errand'])
    await board.get('button[aria-label="Take the tag Bed 1 off"]').trigger('click')
    await until(() => chips().length === 1)
    // Backspace in the empty field takes the last tag off, and a to-do without tags shows the hint again.
    await field.trigger('keydown', { key: 'Backspace' })
    await until(() => chips().length === 0)
    expect(field.attributes('placeholder')).toBe('Add a tag')
  })

  it('lays the date field over the due label, so a tap on iOS lands on the field and opens its picker', async () => {
    const showPicker = vi.fn()
    Object.defineProperty(HTMLInputElement.prototype, 'showPicker', { value: showPicker, configurable: true })
    try {
      const board = await opened()
      const field = board.get('.detail-day .date-field')
      expect(field.attributes('tabindex')).toBeUndefined()
      await field.trigger('click')
      expect(showPicker).toHaveBeenCalledOnce()
    }
    finally {
      delete (HTMLInputElement.prototype as { showPicker?: unknown }).showPicker
    }
  })

  it('keeps steps as to-dos of their own, out of the list', async () => {
    const board = await opened()
    await board.get('.add-step input').setValue('Ask at the market stall')
    await board.get('.add-step').trigger('submit')
    await board.get('.add-step').trigger('submit')
    await until(() => board.findAll('.detail-steps li').length === 1)
    await board.get('.add-step input').setValue('Otherwise the garden centre')
    await board.get('.add-step').trigger('submit')
    await until(() => board.findAll('.detail-steps li').length === 2)
    await board.get('.detail-steps li .tick').trigger('click')
    await until(() => board.get('.detail-steps-count').text() === '1 of 2 steps done')
    expect(names(board)).toEqual(['Fresh basil for Sunday'])
    expect(row(board, 'Fresh basil for Sunday').get('.row-meta').text()).toBe('1 of 2 steps')
    await board.findAll('.detail-steps li .detail-off')[1]!.trigger('click')
    await until(() => board.findAll('.detail-steps li').length === 1)
  })

  it('keeps the note and the name when Esc closes the panel without a blur first', async () => {
    const board = await opened()
    const view = await note(board)
    view.dispatch(view.state.tr.insertText('Ask for the big bunch'))
    await board.get('.title-field').setValue('Fresh basil for Monday')
    await board.get('.detail').trigger('keydown', { key: 'Escape' })
    await until(() => !board.find('.detail').exists())
    const stored = () => [...server.op.storage.resources.values()].find(resource => resource.body.includes('Fresh basil'))!
    await until(() => JSON.parse(stored().body).description !== undefined, 'the note stored')
    expect(JSON.parse(stored().body)).toMatchObject({ name: 'Fresh basil for Monday', description: 'Ask for the big bunch' })
  })

  it('saves the note as Markdown when the person leaves it', async () => {
    const board = await opened()
    const view = await note(board)
    view.dispatch(view.state.tr.insertText('For the pesto. Two big bunches'))
    // Bold from the button above the note, on the last three words.
    const TextSelection = view.state.selection.constructor as unknown as { create: (doc: unknown, anchor: number, head: number) => typeof view.state.selection }
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 16, 31)))
    await board.get('.detail-note-tools .bold').trigger('mousedown')
    await board.get('.note-body').trigger('blur')
    await until(() => row(board, 'Fresh basil for Sunday').find('.row-meta').exists())
    expect(row(board, 'Fresh basil for Sunday').get('.row-meta').text()).toBe('Note')
    // The screen changes at once; the server has it a moment later.
    const stored = () => [...server.op.storage.resources.values()].find(resource => resource.body.includes('Fresh basil'))!
    await until(() => JSON.parse(stored().body).description !== undefined, 'the note stored')
    expect(JSON.parse(stored().body).description).toBe('For the pesto. **Two big bunches**')
  })

  it('shows the stored document only in raw data mode', async () => {
    const board = await opened()
    await board.get('.persona-switch').trigger('click')
    expect(board.get('.persona-menu').text()).toContain('Connected to your Hypersona')
    await board.get('.menu-switch').trigger('click')
    expect(board.get('.menu-switch').attributes('aria-checked')).toBe('true')
    await board.get('.menu-away').trigger('click')
    expect(board.find('.persona-menu').exists()).toBe(false)
    await board.findAll('.detail-tabs button')[1]!.trigger('click')
    expect(board.get('.detail-raw p').text()).toContain('as kept in your Personal persona')
    await until(() => board.get('.detail-raw pre').text().startsWith('{'), 'the stored document')
    expect(JSON.parse(board.get('.detail-raw pre').text())).toMatchObject({ '@type': 'Todo', 'name': 'Fresh basil for Sunday' })
    expect(board.get('.detail-raw a').attributes('href')).toBe(`${BASE}/admin/kinds`)
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await board.get('.detail-raw-actions button').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith(board.get('.detail-raw pre').text())
    expect(board.get('.detail-raw-actions button').text()).toBe('Copied')
  })

  /** The clock is in the test's hands from here, so a delete waits only as long as the test says. */
  const holdClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })

  it('deletes a to-do with its steps', async () => {
    const board = await opened()
    await board.get('.add-step input').setValue('A step')
    await board.get('.add-step').trigger('submit')
    await until(() => board.findAll('.detail-steps li').length === 1)
    await until(() => stored().length === 2, 'the step stored')
    holdClock()
    await board.get('.delete').trigger('click')
    await until(() => board.find('.empty').exists())
    expect(board.find('.detail').exists()).toBe(false)
    expect(stored()).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(6000)
    expect(board.find('.move-note').exists()).toBe(false)
    await until(() => [...server.op.storage.resources.values()].every(resource => resource.kind !== 'data'), 'both deleted on the server')
  })

  it('offers Undo after a delete, which brings the to-do back with its steps and what it held, at its own address', async () => {
    const board = await opened()
    const name = 'Fresh basil for Sunday'
    await board.get('.add-step input').setValue('A step')
    await board.get('.add-step').trigger('submit')
    await until(() => board.findAll('.detail-steps li').length === 1)
    await board.get('.detail .star').trigger('click')
    await until(() => stored().some(body => body.includes('"starred"')), 'the star stored')
    await until(() => stored().length === 2, 'the step stored')
    const addresses = () => [...server.op.storage.resources].filter(([, resource]) => resource.kind === 'data').map(([iri]) => iri)
    const before = addresses()
    holdClock()
    await board.get('.delete').trigger('click')
    await until(() => board.find('.empty').exists())
    expect(board.get('.move-note').text()).toContain(`Deleted “${name}”`)

    await board.get('.move-note button').trigger('click')
    expect(board.find('.move-note').exists()).toBe(false)
    expect(names(board)).toEqual([name])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(addresses()).toEqual(before)
    const back = stored().map(body => JSON.parse(body) as Record<string, unknown>)
    const parent = back.find(each => each.name === name)!
    expect(parent).toMatchObject({ starred: true })
    expect(back.find(each => each.name === 'A step')).toMatchObject({ stepOf: expect.any(String) })
    await row(board, name).get('.row-main').trigger('click')
    await until(() => board.findAll('.detail-steps li').length === 1)
  })

  it('offers Undo after deleting a step, and keeps the to-do open', async () => {
    const board = await opened()
    await board.get('.add-step input').setValue('A step')
    await board.get('.add-step').trigger('submit')
    await until(() => board.findAll('.detail-steps li').length === 1)
    await until(() => stored().length === 2, 'the step stored')
    holdClock()
    await board.get('.detail-steps .detail-off').trigger('click')
    await until(() => board.findAll('.detail-steps li').length === 0)
    expect(board.find('.detail').exists()).toBe(true)
    expect(board.get('.move-note').text()).toContain('Deleted “A step”')
    await board.get('.move-note button').trigger('click')
    await until(() => board.findAll('.detail-steps li').length === 1)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(stored()).toHaveLength(2)
  })

  it('deletes a to-do that was made a moment ago, which gets its address while Undo shows', async () => {
    const board = await opened()
    await until(() => stored().length === 1, 'the to-do stored')
    let release: () => void = () => {}
    server.hold = (_, init) => init.method === 'POST' ? new Promise(resolve => release = resolve) : undefined
    await add(board, 'Lemons')
    await row(board, 'Lemons').get('.row-main').trigger('click')
    holdClock()
    await board.get('.delete').trigger('click')
    await until(() => names(board).length === 1)
    server.hold = undefined
    release()
    await until(() => stored().length === 2, 'the new to-do stored')
    expect(names(board)).toEqual(['Fresh basil for Sunday'])
    await vi.advanceTimersByTimeAsync(6000)
    await until(() => stored().length === 1, 'the new to-do deleted')
    expect(stored()[0]).toContain('Fresh basil for Sunday')
  })

  it('deletes on the next visit what was deleted just before the tab closed', async () => {
    const board = await opened()
    await until(() => stored().length === 1, 'the to-do stored')
    const [iri] = [...server.op.storage.resources].find(([, resource]) => resource.kind === 'data')!
    window.localStorage.setItem(`folio-tasks-held:${PERSONA}`, JSON.stringify({ [iri]: 0 }))
    board.unmount()
    const again = open()
    await until(() => stored().length === 0, 'the to-do deleted')
    expect(again.text()).not.toContain('Fresh basil for Sunday')
  })

  it('still deletes a to-do when the person disconnects while Undo shows', async () => {
    const board = await opened()
    await until(() => stored().length === 1, 'the to-do stored')
    await board.get('.delete').trigger('click')
    await until(() => board.find('.empty').exists())
    expect(stored()).toHaveLength(1)
    await board.get('.persona-switch').trigger('click')
    await board.get('.menu-danger').trigger('click')
    await until(() => board.find('.welcome').exists())
    expect(stored()).toHaveLength(0)
    expect(window.localStorage.getItem(`folio-tasks-held:${PERSONA}`)).toBeNull()
  })

  it('keeps a new step\'s field, and the cursor in it, when the server stores the step', async () => {
    const board = await opened()
    let release: () => void = () => {}
    server.hold = (_, init) => init.method === 'POST' ? new Promise(resolve => release = resolve) : undefined
    await board.get('.add-step input').setValue('Ask at the stall')
    await board.get('.add-step').trigger('submit')
    await until(() => board.findAll('.detail-steps li').length === 1)
    const field = board.get<HTMLTextAreaElement>('.detail-steps li .detail-step-name').element
    field.focus()
    server.hold = undefined
    release()
    await until(() => stored().some(body => body.includes('"Ask at the stall"')), 'the step stored')
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(board.get<HTMLTextAreaElement>('.detail-steps li .detail-step-name').element).toBe(field)
    expect(document.activeElement).toBe(field)
  })

  it('renames a step in place, and keeps its name when it is emptied', async () => {
    const board = await opened()
    await board.get('.add-step input').setValue('Ask at the stall')
    await board.get('.add-step').trigger('submit')
    await until(() => stored().some(body => body.includes('"Ask at the stall"')), 'the step stored')
    const field = board.get<HTMLTextAreaElement>('.detail-steps li .detail-step-name')
    expect(field.attributes('aria-label')).toBe('Step: Ask at the stall')
    // A line break pasted in becomes a space: a step is one line of text.
    await field.setValue('Ask at the\nmarket stall')
    expect(field.element.value).toBe('Ask at the market stall')
    await field.trigger('keydown', { key: 'Enter' })
    await field.trigger('blur')
    await until(() => stored().some(body => body.includes('"Ask at the market stall"')), 'the new name stored')
    expect(board.get<HTMLTextAreaElement>('.detail-steps li .detail-step-name').element.value).toBe('Ask at the market stall')
    // An emptied name goes back to the stored one: the delete button deletes a step.
    await field.setValue('   ')
    await field.trigger('blur')
    await until(() => board.get<HTMLTextAreaElement>('.detail-steps li .detail-step-name').element.value === 'Ask at the market stall')
    expect(board.findAll('.detail-steps li')).toHaveLength(1)
  })

  it('keeps a step\'s typed name when Esc closes the panel without a blur first', async () => {
    const board = await opened()
    await board.get('.add-step input').setValue('Water the basil')
    await board.get('.add-step').trigger('submit')
    await until(() => stored().some(body => body.includes('"Water the basil"')), 'the step stored')
    await board.get('.detail-steps li .detail-step-name').setValue('Water the basil twice')
    await board.get('.detail').trigger('keydown', { key: 'Escape' })
    await until(() => !board.find('.detail').exists())
    await until(() => stored().some(body => body.includes('"Water the basil twice"')), 'the typed name stored')
    expect(stored().filter(body => body.includes('"Water the basil'))).toHaveLength(1)
  })

  /** The bodies of the stored to-dos. */
  function stored(): string[] {
    return [...server.op.storage.resources.values()].filter(resource => resource.kind === 'data').map(resource => resource.body)
  }

  /** The addresses of the stored to-dos with this name. */
  function placed(name: string): string[] {
    return [...server.op.storage.resources.entries()]
      .filter(([, resource]) => resource.kind === 'data' && resource.body.includes(`"${name}"`))
      .map(([id]) => id)
  }

  /** The names of the to-dos stored in the container with this title. */
  async function namesIn(title: string): Promise<string[]> {
    const meta = [...server.op.storage.resources.entries()].find(([, resource]) => resource.kind === 'metadata' && resource.body.includes(`"${title}"`))!
    const members = await server.children(meta[0].replace(/\/meta$/, ''))
    return members
      .filter(member => !member.type.includes('Container'))
      .map(member => JSON.parse(server.op.storage.resources.get(member.id)!.body).name as string)
      .sort()
  }

  async function makeList(board: VueWrapper, title: string) {
    await board.get('.folio-side .new-list').trigger('click')
    await board.get('.new-list-form input').setValue(title)
    await board.get('.new-list-form').trigger('submit')
    await until(() => heading(board) === title)
  }


  it('moves a to-do with its steps to another list, and Undo brings it back', async () => {
    const board = await connected()
    await makeList(board, 'Home')
    await makeList(board, 'Groceries')
    await add(board, 'Fresh basil for Sunday')
    await row(board, 'Fresh basil for Sunday').get('.row-main').trigger('click')
    await until(() => board.find('.detail').exists())
    await board.get('.add-step input').setValue('Ask at the market stall')
    await board.get('.add-step').trigger('submit')
    await until(() => board.findAll('.detail-steps li').length === 1)
    await board.get('.date-field').setValue('2026-11-22')
    await board.get('.detail .star').trigger('click')
    await until(() => placed('Ask at the market stall').length === 1 && server.op.storage.resources.get(placed('Fresh basil for Sunday')[0]!)!.body.includes('"starred"'), 'stored')
    const before = placed('Fresh basil for Sunday')[0]!

    await board.get('.list-value').trigger('click')
    const lines = () => [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')]
    await until(() => lines().length === 3, 'the lists')
    expect(lines()[0]!.textContent.trim()).toBe('Inbox')
    expect(lines().find(each => each.getAttribute('aria-checked') === 'true')!.textContent).toContain('Groceries')
    lines().find(each => each.textContent.includes('Home'))!.click()
    await until(() => lines().length === 0, 'the menu to close')
    expect(names(board)).toEqual([])
    expect(plain(board.get('.list-value').text())).toBe('Home')
    expect(board.findAll('.detail-steps li')).toHaveLength(1)
    expect(board.get('.move-note').text()).toContain('Moved “Fresh basil for Sunday” to Home')

    // Stored once, in the other container, with everything it had; the step moved with it.
    await until(() => placed('Fresh basil for Sunday').length === 1 && placed('Fresh basil for Sunday')[0] !== before && placed('Ask at the market stall').length === 1, 'moved on the server')
    await until(() => !board.find('.row-mark').exists())
    expect(await namesIn('Home')).toEqual(['Ask at the market stall', 'Fresh basil for Sunday'])
    expect(await namesIn('Groceries')).toEqual([])
    expect(JSON.parse(server.op.storage.resources.get(placed('Fresh basil for Sunday')[0]!)!.body)).toMatchObject({ starred: true, due: expect.any(String) })

    const moved = placed('Fresh basil for Sunday')[0]!
    await board.get('.move-note button').trigger('click')
    expect(plain(board.get('.list-value').text())).toBe('Groceries')
    expect(names(board)).toEqual(['Fresh basil for Sunday'])
    await until(() => placed('Fresh basil for Sunday').length === 1 && placed('Fresh basil for Sunday')[0] !== moved && placed('Ask at the market stall').length === 1, 'moved back on the server')
    await until(() => !board.find('.row-mark').exists())
    expect(await namesIn('Groceries')).toEqual(['Ask at the market stall', 'Fresh basil for Sunday'])
    expect(await namesIn('Home')).toEqual([])
  })

  it('leaves a to-do where it was when the server refuses its copy, also after a reload', async () => {
    const board = await connected()
    await makeList(board, 'Home')
    await makeList(board, 'Groceries')
    await add(board, 'Fresh basil for Sunday')
    await until(() => placed('Fresh basil for Sunday').length === 1 && !board.find('.row-mark').exists(), 'stored')
    const before = placed('Fresh basil for Sunday')[0]!
    await row(board, 'Fresh basil for Sunday').get('.row-main').trigger('click')
    await until(() => board.find('.detail').exists())

    // Only the create is refused: without one write for the move, the delete of the original would go through.
    server.refuseWrites = 403
    server.refuseMethods = ['POST']
    await pick(board, '.list-value', 'Home')
    await until(() => names(board).includes('Fresh basil for Sunday'), 'back in Groceries')
    expect(placed('Fresh basil for Sunday')).toEqual([before])
    expect(await namesIn('Groceries')).toEqual(['Fresh basil for Sunday'])
    expect(await namesIn('Home')).toEqual([])

    server.refuseWrites = undefined
    const again = open()
    await until(() => again.findAll('.lists')[1]?.findAll('.list-item').length === 2)
    await again.findAll('.lists')[1]!.findAll('.list-item').find(item => item.get('.list-name').text().startsWith('Groceries'))!.trigger('click')
    await until(() => names(again).includes('Fresh basil for Sunday'), 'still there after a reload')
    expect(placed('Fresh basil for Sunday')).toEqual([before])
  })

  // Every property moves with the to-do: those of the Todo shape, and one the shape does not name (THU-481).
  it('keeps every property another app stored when the to-do moves, also one outside the Todo shape', async () => {
    const board = await connected(20)
    await makeList(board, 'Home')
    const root = server.op.storage.root
    const home = (await server.children(root)).find(child => child.type.includes('Container'))!
    server.addFromElsewhere(home.id, 'Olive oil', { description: 'Extra virgin', starred: true, due: '2026-11-21T23:00:00.000Z', dateCreated: '2026-11-01T09:00:00.000Z', 'https://example.org/vocab#aisle': 'Oils' })
    await board.findAll('.list-item')[0]!.trigger('click')
    await until(() => names(board).includes('Olive oil'), 'the other app\'s to-do')
    await row(board, 'Olive oil').get('.row-main').trigger('click')
    await until(() => board.find('.detail').exists())
    const before = placed('Olive oil')[0]!

    await pick(board, '.list-value', 'Home')
    await until(() => placed('Olive oil').length === 1 && placed('Olive oil')[0] !== before && !board.find('.row-mark').exists(), 'moved')
    const moved = JSON.parse(server.op.storage.resources.get(placed('Olive oil')[0]!)!.body)
    expect(moved).toMatchObject({ name: 'Olive oil', actionStatus: 'PotentialActionStatus', description: 'Extra virgin', starred: true, due: '2026-11-21T23:00:00.000Z', dateCreated: '2026-11-01T09:00:00.000Z' })
    expect(moved['https://example.org/vocab#aisle']).toEqual([{ '@value': 'Oils' }])
  })

  it('moves a to-do to a new list made from the picker, or to the Inbox', async () => {
    const board = await opened()
    await board.findAll('.list-item')[0]!.trigger('click')
    await row(board, 'Fresh basil for Sunday').get('.row-main').trigger('click')
    await until(() => board.find('.detail').exists())
    await pick(board, '.list-value', 'New list')
    await board.get('input[aria-label="Name of the new list"]').setValue('Garden')
    await board.get('form.detail-select').trigger('submit')
    await until(() => board.find('.list-value').exists(), 'the list')
    await until(() => plain(board.get('.list-value').text()) === 'Garden')
    expect(names(board)).toEqual([])
    expect(board.findAll('.lists')[1]!.findAll('.list-item').map(item => item.text())).toEqual(['🌱Garden1'])

    // Esc leaves the name, not the to-do.
    await pick(board, '.list-value', 'New list')
    await board.get('input[aria-label="Name of the new list"]').trigger('keydown', { key: 'Escape' })
    expect(plain(board.get('.list-value').text())).toContain('Garden')
    expect(board.find('.detail').exists()).toBe(true)
    await pick(board, '.list-value', 'Inbox')
    await until(() => names(board).includes('Fresh basil for Sunday'))
    expect(plain(board.get('.list-value').text())).toBe('Inbox')
    await until(() => placed('Fresh basil for Sunday').length === 1 && !board.find('.row-mark').exists(), 'stored once')
  })

  it('closes with Escape, with Close and with a press beside it, and gives the focus back to the to-do', async () => {
    const board = await opened()
    await board.get('.detail').trigger('keydown', { key: 'Escape' })
    expect(board.find('.detail').exists()).toBe(false)
    await row(board, 'Fresh basil for Sunday').get('.row-main').trigger('click')
    expect(document.activeElement).toBe(board.get('.detail').element)
    await board.get('.detail .close').trigger('click')
    expect(board.find('.detail').exists()).toBe(false)
    await row(board, 'Fresh basil for Sunday').get('.row-main').trigger('click')
    await board.get('.detail-veil').trigger('pointerdown')
    expect(board.find('.detail').exists()).toBe(false)
    await flushPromises()
    expect(document.activeElement).toBe(row(board, 'Fresh basil for Sunday').get('.row-main').element)
    await board.get('.todos .back').trigger('click')
    expect(board.get('.board').classes()).toContain('pane-lists')
  })
})

describe('Round trips', () => {
  it('opens an empty persona with one storage description, one home listing and one search for each kind', async () => {
    await connected()
    // The statuses open once the to-dos show, and find their own container.
    await until(() => homes().length === 2, 'the statuses')
    await until(() => server.op.storage.requests.filter(request => request.method === 'POST' && request.url.endsWith('/types/search')).length === 2, 'the second search')
    const seen = server.op.storage.requests.map(request => `${request.method} ${request.url}`)
    const count = (pattern: RegExp) => seen.filter(each => pattern.test(each)).length
    expect(count(/^GET .*\/storage$/)).toBe(2)
    expect(count(/^POST .*\/types\/search$/)).toBe(2)
    const home = (await server.children(server.op.storage.root)).find(child => child.type.includes('Container'))!
    expect(seen.filter(each => each === `GET ${home.id}`)).toHaveLength(1)
  })

  it('keeps a new to-do on screen when a read that started before it ends after it', async () => {
    const board = await connected(300)
    let release: () => void = () => {}
    let held = false
    server.hold = (url, init) => {
      if (held || !url.endsWith('/types/search') || init.method !== 'POST') return undefined
      held = true
      return new Promise(resolve => release = resolve)
    }
    await until(() => held, 'a read in flight')
    await add(board, 'Basil')
    server.hold = undefined
    release()
    for (let i = 0; i < 10; i++) {
      await new Promise(resolve => setTimeout(resolve, 15))
      expect(names(board)).toContain('Basil')
    }
  })
})

describe('Opening again', () => {
  const lookups = () => server.sent.filter(each => /^GET .*\/shapes$|\/storage$/.test(each) || each === `GET ${server.op.storage.root}`)

  it('goes straight to the to-dos when it already knows where they live', async () => {
    const board = await connected()
    await add(board, 'Basil')
    await until(() => homes().length === 2, 'where the statuses live')
    server.sent.length = 0
    const again = open()
    await until(() => again.find('.board:not(.skeleton)').exists(), 'the to-dos')
    await until(() => names(again).includes('Basil'), 'the to-do Basil')
    expect(lookups()).toEqual([])
  })

  it('looks the folder up again when the remembered one is gone', async () => {
    const board = await connected()
    await add(board, 'Basil')
    await until(() => [...server.op.storage.resources.values()].some(resource => resource.body.includes('Basil')), 'stored')
    const home = (await server.children(server.op.storage.root)).find(child => child.type.includes('Container'))!.id
    for (const iri of [...server.op.storage.resources.keys()].filter(iri => iri === home || iri.startsWith(`${home}/`) || server.op.storage.resources.get(iri)?.parent === home)) {
      server.op.storage.resources.delete(iri)
    }
    const again = open()
    await until(() => again.find('.board:not(.skeleton)').exists(), 'the to-dos')
    expect(names(again)).toEqual([])
    await add(again, 'Thyme')
    const [kept] = [...server.remembered.values()]
    expect(JSON.parse(kept!).container).not.toBe(home)
  })

  it('forgets where the to-dos live when the person disconnects', async () => {
    const board = await connected()
    await until(() => homes().length === 2, 'where the statuses live')
    await board.get('.persona-switch').trigger('click')
    await board.get('.menu-danger').trigger('click')
    await until(() => homes().length === 0, 'the addresses gone')
    // What Folio noted to finish the disconnect with goes once every part is cleared.
    await until(() => server.remembered.size === 0, 'nothing remembered')
    expect(homes()).toEqual([])
  })
})

describe('Shared with other apps', () => {
  it('marks a to-do another app added while this one is open', async () => {
    const board = await connected(20)
    await add(board, 'Mine')
    const home = (await server.children(server.op.storage.root)).find(child => child.type.includes('Container'))!
    server.addFromElsewhere(home.id, 'Olive oil')
    await until(() => names(board).includes('Olive oil'), 'the to-do from another app')
    expect(row(board, 'Olive oil').classes()).toContain('fresh')
    expect(row(board, 'Olive oil').get('.row-meta').text()).toBe('Added by another app · today')
    expect(row(board, 'Mine').classes()).not.toContain('fresh')
    await row(board, 'Olive oil').get('.row-main').trigger('click')
    expect(row(board, 'Olive oil').classes()).not.toContain('fresh')
  })

  it('names the assistant that added a to-do, on its card and on its row (THU-530)', async () => {
    const claude = 'https://claude.ai/oauth/mcp-oauth-client-metadata'
    server.catalog = { [claude]: 'Claude' }
    const board = await connected(20)
    await add(board, 'Mine')
    const home = (await server.children(server.op.storage.root)).find(child => child.type.includes('Container'))!
    server.writers.set(server.addFromElsewhere(home.id, 'Call Anna about the shed'), { created: claude, modified: claude })
    await until(() => row(board, 'Call Anna about the shed')?.find('.row-by').exists(), 'who added it')
    expect(row(board, 'Call Anna about the shed').get('.row-meta').text()).toBe('Added by Claude · today')

    // It stays once the to-do is no longer new, and the board shows it too, also without asking again.
    window.localStorage.setItem('folio.tasks.view', 'board')
    server.sent.length = 0
    const again = open()
    await until(() => again.find('.card-by').exists(), 'the card')
    expect(again.findAll('.todo-card').map(card => [card.get('.card-title').text(), card.find('.card-by').exists() && card.get('.card-by').text()]))
      .toEqual(expect.arrayContaining([['Call Anna about the shed', 'Added by Claude'], ['Mine', false]]))
    expect(server.sent.filter(each => each.startsWith('HEAD') || each.endsWith('/api/catalog'))).toEqual([])
  })

  it('does not say an assistant finished what the person ticks off right after it was added', async () => {
    const claude = 'https://claude.ai/oauth/mcp-oauth-client-metadata'
    server.catalog = { [claude]: 'Claude' }
    window.localStorage.setItem('folio.tasks.view', 'board')
    const board = await connected(20)
    const home = (await server.children(server.op.storage.root)).find(child => child.type.includes('Container'))!
    const todo = server.addFromElsewhere(home.id, 'Call Anna')
    server.writers.set(todo, { created: claude, modified: claude, at: new Date().toISOString() })
    const card = () => board.findAll('.todo-card').find(each => each.get('.card-title').text() === 'Call Anna')
    await until(() => card()?.find('.card-by').exists() === true, 'who added it')
    // Hypersona names Folio as the last writer only once the change is stored.
    server.hold = async (url, init) => {
      if (url !== todo || init.method !== 'PUT') return
      await new Promise(resolve => setTimeout(resolve, 60))
      server.writers.set(todo, { created: claude, modified: `${ORIGIN}/client.json`, at: new Date().toISOString() })
    }
    server.sent.length = 0
    await card()!.get('[role="checkbox"]').trigger('click')
    await until(() => server.sent.includes(`HEAD ${todo}`), 'the question who finished it')
    expect(server.sent.indexOf(`PUT ${todo}`)).toBeGreaterThanOrEqual(0)
    expect(server.sent.indexOf(`HEAD ${todo}`)).toBeGreaterThan(server.sent.indexOf(`PUT ${todo}`))
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(card()!.get('.card-by').text()).toBe('Added by Claude')
  })

  it('keeps a refused to-do on screen with Try again and Undo', async () => {
    const board = await connected()
    server.refuseWrites = 403
    await add(board, 'Not allowed')
    await until(() => board.find('.todo-row.failed').exists(), 'the refused row')
    expect(row(board, 'Not allowed').get('.row-mark').text()).toBe('Couldn’t save')
    expect(row(board, 'Not allowed').findAll('.row-button').map(button => button.text())).toEqual(['Undo', 'Try again'])

    server.refuseWrites = undefined
    await row(board, 'Not allowed').findAll('.row-button')[1]!.trigger('click')
    await until(() => !board.find('.todo-row.failed').exists(), 'the row saved')
    await until(() => [...server.op.storage.resources.values()].some(resource => resource.body.includes('Not allowed')), 'stored')

    server.refuseWrites = 403
    await add(board, 'Also refused')
    await until(() => row(board, 'Also refused')?.classes().includes('failed'), 'the second refused row')
    await row(board, 'Also refused').findAll('.row-button')[0]!.trigger('click')
    await until(() => !names(board).includes('Also refused'), 'undone')
  })

  it('says in plain words that a refused to-do has to be saved before it is ticked', async () => {
    const board = await connected()
    server.refuseWrites = 403
    await add(board, 'Not allowed')
    await until(() => board.find('.todo-row.failed').exists(), 'the refused row')
    await row(board, 'Not allowed').get('[role="checkbox"]').trigger('click')
    await until(() => board.find('.problem').exists(), 'the message')
    expect(board.get('.problem').text()).toBe('That change wasn’t saved: Hypersona has not taken this to-do yet. Choose Try again first, in the list.')
    expect(row(board, 'Not allowed').get('.row-mark').text()).toBe('Couldn’t save')
  })

  it('adds no step to a refused to-do, which would lose it once the to-do is saved', async () => {
    const board = await connected()
    server.refuseWrites = 403
    await add(board, 'Not allowed')
    await until(() => board.find('.todo-row.failed').exists(), 'the refused row')
    server.refuseWrites = undefined
    await row(board, 'Not allowed').get('.row-main').trigger('click')
    await board.get('.add-step input').setValue('A step')
    await board.get('.add-step').trigger('submit')
    await until(() => board.find('.detail-problem').exists(), 'the message')
    expect(board.get('.detail-problem').text()).toContain('Hypersona has not taken this to-do yet.')
    expect(board.findAll('.detail-steps li')).toHaveLength(0)
    expect((board.get('.add-step input').element as HTMLInputElement).value).toBe('A step')
    expect([...server.op.storage.resources.values()].some(resource => resource.body.includes('A step'))).toBe(false)

    await row(board, 'Not allowed').findAll('.row-button')[1]!.trigger('click')
    await until(() => !board.find('.todo-row.failed').exists(), 'the row saved')
    await board.get('.add-step input').setValue('A step')
    await board.get('.add-step').trigger('submit')
    await until(() => [...server.op.storage.resources.values()].some(resource => resource.body.includes('A step')), 'the step stored')
    expect((board.get('.add-step input').element as HTMLInputElement).value).toBe('')
    const again = open()
    await until(() => names(again).includes('Not allowed'), 'the to-do after a reload')
    await row(again, 'Not allowed').get('.row-main').trigger('click')
    await until(() => again.findAll('.detail-steps li').length === 1, 'its step')
  })

  it('says how to go on with a refused step, which has no Try again', async () => {
    const board = await connected()
    await add(board, 'Basil')
    await until(() => [...server.op.storage.resources.values()].some(resource => resource.body.includes('Basil')), 'stored')
    await row(board, 'Basil').get('.row-main').trigger('click')
    server.refuseWrites = 403
    await board.get('.add-step input').setValue('A step')
    await board.get('.add-step').trigger('submit')
    await until(() => board.findAll('.detail-steps li').length === 1, 'the step')
    await until(() => [...server.device.values].some(([name, kept]) => name.endsWith(' refused') && kept.includes('A step')), 'the refusal')
    await board.get('.detail-steps li .tick').trigger('click')
    await until(() => board.find('.detail-problem').exists(), 'the message')
    expect(board.get('.detail-problem').text()).toBe('That change wasn’t saved: Hypersona has not taken this step yet. Delete it and add it again.')
    await board.get('.detail-steps li .detail-off').trigger('click')
    await until(() => board.findAll('.detail-steps li').length === 0, 'the step gone')
  })

  it('shows a refused to-do again after a reload, until the person undoes it or it is saved', async () => {
    const board = await connected()
    server.refuseWrites = 403
    await add(board, 'Not allowed')
    await add(board, 'Also refused')
    await until(() => board.findAll('.todo-row.failed').length === 2, 'the refused rows')

    // The fixture would refuse the search a page opens with too.
    server.refuseWrites = undefined
    const again = open()
    await until(() => again.findAll('.todo-row.failed').length === 2, 'the refused rows after a reload')
    expect(row(again, 'Not allowed').get('.row-mark').text()).toBe('Couldn’t save')
    await row(again, 'Also refused').findAll('.row-button')[0]!.trigger('click')
    await until(() => !names(again).includes('Also refused'), 'undone')
    await row(again, 'Not allowed').get('.row-main').trigger('click')
    await row(again, 'Not allowed').findAll('.row-button')[1]!.trigger('click')
    await until(() => [...server.op.storage.resources.values()].some(resource => resource.body.includes('Not allowed')), 'stored')
    await until(() => !again.find('.todo-row.failed').exists(), 'the row saved')
    // It is the person's own: no glow of a to-do that just arrived, and the panel stays open.
    expect(row(again, 'Not allowed').classes()).not.toContain('fresh')
    expect(again.find('.detail').exists()).toBe(true)

    const later = open()
    await until(() => names(later).includes('Not allowed'), 'the stored row')
    expect(names(later)).not.toContain('Also refused')
    expect(later.find('.todo-row.failed').exists()).toBe(false)
  })
})

describe('Losing and ending the connection', () => {
  it('keeps the to-dos on screen and offers to connect again', async () => {
    let sent = ''
    const board = await connected(20)
    await add(board, 'Still here')
    server.expired = true
    await until(() => board.find('.lost-card').exists(), 'the lost access card')
    expect(board.get('.lost-card h2').text()).toBe('Folio Tasks lost access to your to-dos.')
    expect(names(board)).toEqual(['Still here'])
    expect(board.get('.persona-switch-state').text()).toBe('Not connected')
    expect(board.get('.add-bar input').attributes('disabled')).toBeDefined()
    await app!.setProps({ go: (href: string) => sent = href })
    await board.get('.lost-card .connect').trigger('click')
    await until(() => sent !== '')
    expect(sent).toMatch(/^https?:/)
  })

  it('does not end the connection again when a read comes back refused while Connect again is under way', async () => {
    let sent = ''
    const board = await connected()
    await app!.setProps({ go: (href: string) => sent = href })
    // One read of the board takes longer than the others, and Hypersona takes a moment to answer Connect.
    const gates = { read: gate(), connect: gate() }
    server.hold = (url) => {
      if (!url.startsWith(`${BASE}/p/`)) return board.find('.lost-card').exists() ? gates.connect.wait() : undefined
      return gates.read.used() ? undefined : gates.read.wait()
    }
    server.expired = true
    document.dispatchEvent(new Event('visibilitychange'))
    await until(() => gates.read.used(), 'a read on its way')
    document.dispatchEvent(new Event('visibilitychange'))
    await until(() => board.find('.lost-card').exists(), 'the lost access card')
    const ended = vi.spyOn(OAuthSession.prototype, 'disconnect')
    await board.get('.lost-card .connect').trigger('click')
    await until(() => gates.connect.used(), 'Connect on its way')
    gates.read.open()
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(ended).not.toHaveBeenCalled()
    gates.connect.open()
    await until(() => sent !== '', 'the trip to Hypersona')
    expect(sent).toMatch(/^https?:/)
  })

  it('notices on a write as well', async () => {
    const board = await connected()
    server.expired = true
    await board.get('.add-bar input').setValue('Too late')
    await board.get('.add-bar').trigger('submit')
    await until(() => board.find('.lost-card').exists())
    expect(board.get('.lost-card h2').text()).toBe('Folio Tasks lost access to your to-dos.')
  })

  it('keeps the connection when Hypersona cannot be reached for a moment', async () => {
    await connected()
    const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {})
    const timer = vi.spyOn(window, 'setTimeout')
    const down: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.startsWith(BASE) && !url.endsWith('/config.json')) throw new TypeError('Failed to fetch')
      return server.fetch(input, init)
    }
    app?.unmount()
    app = mount(App, { props: { fetch: down, store: server.store, remember: server.remember, refreshMs: 0, sync: server.sync }, attachTo: document.body })
    await until(() => app!.find('.so-note').exists(), 'the note')
    expect(app.get('.so-note').text()).toBe('Folio Tasks can’t reach Hypersona right now. You’re still connected; it tries again in a moment.')
    expect(timer).toHaveBeenCalledWith(expect.any(Function), 10_000)
    timer.mock.calls.find(call => call[1] === 10_000)![0]()
    expect(reload).toHaveBeenCalled()
    const again = open()
    await until(() => again.find('.board:not(.skeleton)').exists(), 'the to-dos again, without Connect')
  })

  it('stops trying after a minute and shows the error, still connected', async () => {
    await connected()
    vi.spyOn(window.location, 'reload').mockImplementation(() => {})
    window.sessionStorage.setItem('folio.retries', JSON.stringify({ count: 6, at: Date.now() }))
    const timer = vi.spyOn(window, 'setTimeout')
    const broken: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.startsWith(BASE) && !url.endsWith('/config.json')) throw new TypeError('Cannot read properties of undefined')
      return server.fetch(input, init)
    }
    app?.unmount()
    app = mount(App, { props: { fetch: broken, store: server.store, remember: server.remember, refreshMs: 0, sync: server.sync }, attachTo: document.body })
    await until(() => app!.find('.so-note').exists(), 'the note')
    expect(app.get('.so-note').text()).toBe('That didn’t work: Cannot read properties of undefined')
    expect(timer.mock.calls.some(call => call[1] === 10_000)).toBe(false)
    const again = open()
    await until(() => again.find('.board:not(.skeleton)').exists(), 'the to-dos again, without Connect')
  })

  it('waits for the network when it cannot read its own settings offline', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const listen = vi.spyOn(window, 'addEventListener')
    const offline = mount(App, { props: { fetch: async () => { throw new TypeError('Failed to fetch') }, store: server.store, remember: server.remember, refreshMs: 0 } })
    await until(() => offline.find('.so-note').exists(), 'the note')
    expect(offline.get('.so-note').text()).toBe('This app can’t reach the network right now. It opens again once you’re back online.')
    expect(listen).toHaveBeenCalledWith('online', expect.any(Function), { once: true })
    offline.unmount()
    online.mockRestore()
  })

  it('goes back to the welcome screen when a kept session no longer works', async () => {
    await connected()
    server.expired = true
    const back = open()
    await until(() => back.find('.welcome').exists())
    expect(back.get('.so-note').text()).toBe('Folio Tasks lost its connection. Connect again to carry on.')
  })

  it('is dark while the person is in Folio and chose so, and shows the first page by day', async () => {
    const dark = () => document.documentElement.classList.contains('night')
    await connected()
    expect(dark()).toBe(false)
    turn()
    try {
      await until(dark, 'the night')
      server.expired = true
      const back = open()
      await until(() => back.find('.welcome').exists())
      expect(dark()).toBe(false)
    }
    finally {
      turn()
    }
  })

  it.each(['tasks', 'memories'])('forgets the memories on this device when the person turned Folio off in Hypersona and %s opens', async (part) => {
    await connected()
    app!.unmount()
    const kept = `hypersona ${JSON.stringify([BASE, PERSONA, 'https://hypersona.org/shapehub/notes/1.1.0#Memory', 'Memories'])}`
    await server.device.set(kept, '{}')
    server.expired = true
    address(`${ORIGIN}/${part}`)
    const back = open()
    await until(() => back.find('.so-note').exists(), 'the page before Connect')
    await until(() => !server.device.values.has(kept), 'the memories gone')
    expect(back.get('.so-note').text()).toContain('lost its connection')
  })

  it('forgets them too when the connection ends while Folio is open', async () => {
    const board = await connected()
    const kept = `hypersona ${JSON.stringify([BASE, PERSONA, 'https://hypersona.org/shapehub/notes/1.1.0#Memory', 'Memories'])}`
    await server.device.set(kept, '{}')
    await server.device.set('to-dos', '{}')
    server.expired = true
    document.dispatchEvent(new Event('visibilitychange'))
    await until(() => board.find('.lost-card').exists(), 'the lost connection shown')
    await until(() => !server.device.values.has(kept), 'the memories gone')
    // Connect again carries on with the rest, so that stays.
    expect(server.device.values.has('to-dos')).toBe(true)
  })

  it('forgets the memories of a persona when the person switches Folio to another one', async () => {
    const board = await connected()
    const kept = `hypersona ${JSON.stringify([BASE, PERSONA, 'https://hypersona.org/shapehub/notes/1.1.0#Memory', 'Memories'])}`
    await server.device.set(kept, '{}')
    let sent = ''
    board.unmount()
    app = mount(App, { props: { fetch: server.fetch, store: server.store, remember: server.remember, go: (href: string) => sent = href, refreshMs: 0, sync: server.sync }, attachTo: document.body })
    const there = app
    await until(() => there.find('.persona-switch').exists(), 'Tasks open')
    await there.get('.persona-switch').trigger('click')
    await there.findAll('button').find(button => button.text().startsWith('Switch persona'))!.trigger('click')
    await until(() => sent !== '', 'the trip to Hypersona')
    expect(server.device.values.has(kept)).toBe(true)
    server.pick('persona-work', 'Work')
    address(server.op.authorize(sent))
    open()
    await until(() => !server.device.values.has(kept), 'the memories of Personal gone')
  })

  it('leaves the Memories page when the connection ends there, so no change is taken that it cannot keep', async () => {
    const tasks = await connected()
    tasks.unmount()
    address(`${ORIGIN}/memories`)
    const page = open()
    await until(() => page.find('.mem-empty').exists(), 'the memories, none yet')
    expect(page.text()).toContain('Nothing remembered yet')
    server.expired = true
    document.dispatchEvent(new Event('visibilitychange'))
    await until(() => page.find('.so-note').exists() || page.find('.folio.lost').exists(), 'the lost connection shown')
    expect(page.find('.mem').exists()).toBe(false)
    expect(page.get('.so-note').text()).toBe('Folio Memories lost its connection. Connect again to carry on.')
  })

  it('disconnects from the persona menu and forgets the session, and the memories Folio kept on this device', async () => {
    const board = await connected()
    const kept = `hypersona ${JSON.stringify([BASE, PERSONA, 'https://hypersona.org/shapehub/notes/1.1.0#Memory', 'Memories'])}`
    await server.device.set(kept, '{}')
    await board.get('.persona-switch').trigger('click')
    await board.get('.menu-danger').trigger('click')
    await until(() => board.find('.welcome').exists(), 'the page before Connect')
    await until(() => !server.device.values.has(kept), 'the memories gone')
    const again = open()
    await until(() => again.find('.welcome').exists())
    expect(again.find('button.connect').exists()).toBe(true)
  })

  it('finishes the next Connect when a read of the disconnected board is refused after it started (THU-586)', async () => {
    const board = await connected()
    // A read of the board is on its way when the person disconnects, as when the live stream heard of a change.
    let release!: () => void
    const gate = new Promise<void>(resolve => release = resolve)
    let held = false
    server.hold = (url) => {
      if (held || !url.startsWith(`${BASE}/p/`)) return undefined
      held = true
      return gate
    }
    document.dispatchEvent(new Event('visibilitychange'))
    await until(() => held, 'a read on its way')
    server.hold = undefined
    await board.get('.persona-switch').trigger('click')
    await board.get('.menu-danger').trigger('click')
    let sent = ''
    await app!.setProps({ go: (href: string) => sent = href })
    await until(() => board.find('button.connect').exists(), 'the page before Connect')
    await board.get('button.connect').trigger('click')
    await until(() => sent !== '', 'the trip to Hypersona')
    // The read comes back refused, since the board's connection has ended, while the browser is on its way.
    server.expired = true
    release()
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve, 20))
    server.expired = false
    address(server.op.authorize(sent))
    const back = open()
    await until(() => back.find('.board:not(.skeleton)').exists() || back.find('.so-note').exists(), 'back from Hypersona')
    expect(back.find('.so-note').exists() ? back.get('.so-note').text() : undefined).toBeUndefined()
    expect(back.get('.persona-switch-state').text()).toBe('Persona')
  })

  it('counts a lost connection again once the person came back from Hypersona with Back', async () => {
    let sent = ''
    const board = await connected()
    await app!.setProps({ go: (href: string) => sent = href })
    await board.get('.persona-switch').trigger('click')
    await board.get('.menu-primary').trigger('click')
    await until(() => sent !== '', 'the trip to Hypersona')
    // Back: the browser shows this page again from its back/forward cache, as it was.
    const shown = new Event('pageshow')
    Object.defineProperty(shown, 'persisted', { value: true })
    window.dispatchEvent(shown)
    server.expired = true
    document.dispatchEvent(new Event('visibilitychange'))
    await until(() => board.find('.lost-card').exists(), 'the lost connection shown')
    expect(board.get('.lost-card').attributes('role')).toBe('alertdialog')
  })

  it('opens Hypersona to manage access', async () => {
    const opened = vi.spyOn(window, 'open').mockReturnValue(null)
    const board = await connected()
    await board.get('.persona-switch').trigger('click')
    expect(board.get('.menu-heading').text()).toBe('Folio works in Personal')
    await board.findAll('.persona-menu button.menu-item')[0]!.trigger('click')
    expect(opened).toHaveBeenCalledWith(`${BASE}/admin/apps`, '_blank', 'noopener')
  })

  it('asks Hypersona which persona on Switch persona, marking the one in use', async () => {
    let sent = ''
    const board = await connected()
    await app!.setProps({ go: (href: string) => sent = href })
    await board.get('.persona-switch').trigger('click')
    await board.get('.menu-primary').trigger('click')
    await until(() => sent !== '')
    const pushed = server.op.pushed.get(new URL(sent).searchParams.get('request_uri')!)!
    expect(pushed.get('prompt')).toBe('select_account')
    expect(pushed.get('login_hint')).toBe(`${BASE}/p/${PERSONA}/storage`)
  })

  it('says which persona it works in now after a switch', async () => {
    // As if the last connection was for another persona of the same person.
    server.store.setItem(`hypersona.oauth:${JSON.stringify([BASE, `${ORIGIN}/client.json`, ''])}`, JSON.stringify({ persona: `${BASE}/cid/persona-0` }))
    const board = await connected()
    expect(board.get('.switch-note').text()).toBe('Now working in Personal')
    const again = open()
    await until(() => again.find('.board:not(.skeleton)').exists())
    expect(again.find('.switch-note').exists()).toBe(false)
  })

  it('connects again to the same persona after the connection was lost', async () => {
    await connected()
    server.expired = true
    let sent = ''
    const back = open(0, href => sent = href)
    await until(() => back.find('.welcome').exists())
    await back.get('button.connect').trigger('click')
    await until(() => sent !== '')
    const pushed = server.op.pushed.get(new URL(sent).searchParams.get('request_uri')!)!
    expect(pushed.get('login_hint')).toBe(`${BASE}/p/${PERSONA}/storage`)
    expect(pushed.has('prompt')).toBe(false)
  })
})

describe('Saving in the background', () => {
  /** Holds every request for the persona's data until `release()` is called. */
  function holdData(): () => void {
    let release!: () => void
    const gate = new Promise<void>(resolve => release = resolve)
    server.hold = url => url.startsWith(`${BASE}/p/`) ? gate : undefined
    return () => {
      server.hold = undefined
      release()
    }
  }

  const stored = (name: string) => [...server.op.storage.resources.values()].find(resource => resource.body.includes(name))

  it('shows placeholder rows on the first open until the first read is done', async () => {
    let sent = ''
    const welcome = open(0, href => sent = href)
    await until(() => welcome.find('.welcome').exists())
    await welcome.get('button.connect').trigger('click')
    await until(() => sent !== '')
    address(server.op.authorize(sent))
    const release = holdData()
    const board = open()
    await until(() => board.find('.board:not(.skeleton)').exists(), 'the board')
    expect(heading(board)).toBe('To-dos')
    expect(board.findAll('.placeholder-row')).toHaveLength(6)
    expect(board.find('.list-placeholder').exists()).toBe(true)
    expect(board.find('.refresh-line').exists()).toBe(false)
    release()
    await until(() => board.find('.empty').exists(), 'the empty page')
    expect(board.find('.placeholder-row').exists()).toBe(false)
  })

  it('opens from the copy on this device and checks for changes with a thin line', async () => {
    const board = await connected()
    await add(board, 'Oat milk')
    await until(() => stored('Oat milk') !== undefined, 'stored')
    await new Promise(resolve => setTimeout(resolve, 250))
    const release = holdData()
    const again = open()
    await until(() => names(again).includes('Oat milk'), 'the copy on this device')
    expect(again.find('.placeholder-row').exists()).toBe(false)
    expect(again.find('.refresh-line').exists()).toBe(true)
    release()
    await until(() => !again.find('.refresh-line').exists(), 'the check done')
  })

  it('keeps changes on this device while offline and saves them when back', async () => {
    const board = await connected()
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    server.op.storage.offline = true
    server.network.online = false
    window.dispatchEvent(new Event('offline'))
    await until(() => board.find('.offline-line').exists(), 'the offline line')
    expect(board.get('.offline-line').text()).toBe('You’re offline. Changes stay on this device and save when you’re back.')
    expect(board.get('.persona-switch-state').text()).toBe('Offline')
    await add(board, 'Pick up the parcel')
    await until(() => row(board, 'Pick up the parcel').find('.row-mark').exists(), 'the not saved mark')
    expect(row(board, 'Pick up the parcel').get('.row-mark').text()).toBe('Not saved yet')

    online.mockReturnValue(true)
    server.op.storage.offline = false
    server.network.online = true
    window.dispatchEvent(new Event('online'))
    server.network.notifyOnline()
    await until(() => stored('Pick up the parcel') !== undefined, 'stored when back')
    await until(() => !board.find('.offline-line').exists() && !row(board, 'Pick up the parcel').find('.row-mark').exists(), 'the marks gone')
  })

  it('moves a to-do while offline and stores it once, in the other list, when back', async () => {
    const board = await connected()
    await board.get('.folio-side .new-list').trigger('click')
    await board.get('.new-list-form input').setValue('Errands')
    await board.get('.new-list-form').trigger('submit')
    await until(() => heading(board) === 'Errands')
    await board.findAll('.list-item')[0]!.trigger('click')
    await add(board, 'Post the letter')
    await until(() => stored('Post the letter') !== undefined && !board.find('.row-mark').exists(), 'stored')
    const copies = () => [...server.op.storage.resources.entries()].filter(([, resource]) => resource.kind === 'data' && resource.body.includes('Post the letter')).map(([id]) => id)
    const before = copies()[0]!

    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    server.op.storage.offline = true
    server.network.online = false
    window.dispatchEvent(new Event('offline'))
    await until(() => board.find('.offline-line').exists(), 'the offline line')
    await row(board, 'Post the letter').get('.row-main').trigger('click')
    await pick(board, '.list-value', 'Errands')
    expect(names(board)).toEqual([])
    expect(copies()).toEqual([before])

    online.mockReturnValue(true)
    server.op.storage.offline = false
    server.network.online = true
    window.dispatchEvent(new Event('online'))
    server.network.notifyOnline()
    await until(() => copies().length === 1 && copies()[0] !== before, 'one copy, moved')
    const errands = [...server.op.storage.resources.entries()].find(([, resource]) => resource.kind === 'metadata' && resource.body.includes('"Errands"'))![0].replace(/\/meta$/, '')
    expect((await server.children(errands)).map(member => member.id)).toContain(copies()[0])
  })

  it('shows both versions side by side when another app changed the same thing', async () => {
    const board = await connected()
    await add(board, 'Fresh basil')
    await until(() => stored('Fresh basil') !== undefined, 'stored')
    const resource = [...server.op.storage.resources.entries()].find(([, value]) => value.body.includes('Fresh basil'))![0]
    const theirs = JSON.parse(stored('Fresh basil')!.body) as Record<string, unknown>
    server.op.storage.update(resource, JSON.stringify({ ...theirs, name: 'Fresh basil, two bunches' }))

    await row(board, 'Fresh basil').get('.row-main').trigger('click')
    await until(() => board.find('.detail').exists())
    const field = board.get('.title-field')
    await field.setValue('Fresh basil for Sunday')
    await field.trigger('blur')
    await until(() => board.find('.conflict').exists(), 'the conflict notice')
    expect(names(board)).toEqual(['Fresh basil, two bunches'])
    expect(board.get('.todo-row .row-mark').text()).toBe('Changed elsewhere')
    const [theirsSide, mineSide] = board.findAll('.version')
    expect(theirsSide!.get('dd').text()).toBe('Fresh basil, two bunches')
    expect(mineSide!.get('dd').text()).toBe('Fresh basil for Sunday')

    await mineSide!.get('button').trigger('click')
    await until(() => JSON.parse(stored('Fresh basil')!.body).name === 'Fresh basil for Sunday', 'mine stored')
    await until(() => !board.find('.conflict').exists(), 'the notice gone')
  })
})

describe('The board', () => {
  beforeEach(() => window.localStorage.removeItem('folio.tasks.view'))

  const column = (board: VueWrapper, name: string) => board.findAll('.column').find(each => each.attributes('aria-label') === name)!
  const cards = (board: VueWrapper, name: string) => column(board, name).findAll('.todo-card .card-title').map(each => each.text())

  async function addCard(board: VueWrapper, name: string) {
    await column(board, 'Not started').get('.column-add').trigger('click')
    await board.get('.card-new input').setValue(name)
    await board.get('.card-new').trigger('submit')
    await until(() => cards(board, 'Not started').includes(name), `the card ${name}`)
  }

  it('opens on the board, with one column per default status, each named once', async () => {
    const board = await connected()
    expect(board.get('.view[aria-pressed="true"]').text()).toBe('Board')
    expect(board.findAll('.band-name')).toEqual([])
    expect(board.findAll('.column-name').map(name => name.text())).toEqual(['Not started', 'In progress', 'Waiting', 'Done'])
    await addCard(board, 'Order seed potatoes')
    await addCard(board, 'Plant the garlic')
    expect(cards(board, 'Not started')).toEqual(['Plant the garlic', 'Order seed potatoes'])
    expect(column(board, 'Not started').get('.column-count').text()).toBe('2')
    expect(board.get('.page-summary').text()).toBe('The same to-dos as on your pages and in Recall.')
  })

  it('keeps the name field open after Enter, for the next to-do, until Esc or a press elsewhere', async () => {
    const board = await connected()
    await addCard(board, 'Buy screws')
    const field = board.get('.card-new input')
    expect((field.element as HTMLInputElement).value).toBe('')
    await field.setValue('Paint the door')
    await board.get('.card-new').trigger('submit')
    await until(() => cards(board, 'Not started').length === 2, 'both cards')
    await field.trigger('keydown', { key: 'Escape' })
    expect(board.find('.card-new').exists()).toBe(false)
    await column(board, 'Not started').get('.column-add').trigger('click')
    ;(board.get('.card-new input').element as HTMLInputElement).blur()
    await until(() => !board.find('.card-new').exists(), 'the field to close')
  })

  it('draws the board once for a to-do and not for every key, and takes typed words along to another column', async () => {
    let redrawn = 0
    config.global.mixins = [{ updated() { if (['Board', 'DropColumn', 'TodoCard'].includes((this as unknown as { $options: { __name?: string } }).$options.__name ?? '')) redrawn++ } }]
    try {
      const board = await connected()
      await addCard(board, 'Buy screws')
      await column(board, 'Not started').get('.column-add').trigger('click')
      redrawn = 0
      await board.get('.add-bar input').setValue('Water the beans tomorrow')
      expect(board.get('.add-day').text()).toBe('Tomorrow')
      await board.get('.card-new input').setValue('Paint the door')
      expect(redrawn).toBe(0)
      await column(board, 'Waiting').get('.column-add').trigger('click')
      expect(board.findAll('.card-new')).toHaveLength(1)
      const field = column(board, 'Waiting').get('.card-new input').element as HTMLInputElement
      expect(field.value).toBe('Paint the door')
      await until(() => document.activeElement === field, 'the field to take the keys')
      // The list and back: the words are still there, and the focus stays on the button that was pressed.
      const look = (name: string) => board.findAll('.view').find(each => each.text() === name)!
      await look('List').trigger('click')
      ;(look('Board').element as HTMLElement).focus()
      await look('Board').trigger('click')
      await flushPromises()
      expect((column(board, 'Waiting').get('.card-new input').element as HTMLInputElement).value).toBe('Paint the door')
      expect(document.activeElement).toBe(look('Board').element)
      await board.get('.card-new').trigger('submit')
      await until(() => cards(board, 'Waiting').includes('Paint the door'), 'the card in Waiting')
      expect(redrawn).toBeGreaterThan(0)
      await column(board, 'Done').get('.column-add').trigger('click')
      expect((column(board, 'Done').get('.card-new input').element as HTMLInputElement).value).toBe('')
    }
    finally {
      config.global.mixins = []
    }
  })

  it('says why no to-do shows: none yet, none that match the filter, or none left', async () => {
    window.localStorage.setItem('folio.tasks.view', 'list')
    window.localStorage.removeItem('folio.tasks.arrange')
    const board = await connected()
    const says = () => board.get('.empty h2').text()
    expect(says()).toBe('No to-dos yet')
    await board.get('.add-bar input').setValue('Order seed potatoes')
    await board.get('.add-bar').trigger('submit')
    await until(() => !board.find('.empty').exists(), 'the to-do')
    await board.get('.todo-row [role="checkbox"], .todo-row .box').trigger('click')
    await until(() => board.find('.empty').exists(), 'nothing left')
    expect(says()).toBe('Nothing left to do')
    board.unmount()
    window.localStorage.setItem('folio.tasks.arrange', JSON.stringify({ filter: 'starred' }))
    const filtered = open()
    await until(() => filtered.find('.empty').exists(), 'nothing matches')
    expect(filtered.get('.empty h2').text()).toBe('Nothing matches this filter')
    window.localStorage.removeItem('folio.tasks.arrange')
  })

  it('opens on the to-dos on a phone, with the lists one tap away and back again', async () => {
    const board = await connected()
    // `phone-main` shows the to-dos and `phone-side` the menu with the lists, on a phone only (round v263).
    expect(board.get('.folio').classes()).toContain('phone-main')
    await board.get('.phone-bar .back').trigger('click')
    expect(board.get('.folio').classes()).toContain('phone-side')
    await board.findAll('.folio-side .list-item').find(each => each.text().startsWith('Inbox'))!.trigger('click')
    expect(board.get('.folio').classes()).toContain('phone-main')
  })

  it('goes to the lists on a phone to name a new one, and to the new list after that', async () => {
    const board = await connected()
    await board.get('.folio-side .new-list').trigger('click')
    expect(board.get('.folio').classes()).toContain('phone-side')
    await board.get('.new-list-form input').setValue('Allotment')
    await board.get('.new-list-form').trigger('submit')
    await until(() => heading(board) === 'Allotment')
    expect(board.get('.folio').classes()).toContain('phone-main')
  })

  it.each([
    ['the phone’s More menu', '.phone-bar button[aria-label="More"]'],
    ['the More menu of a wide screen', '.more-button'],
    ['the menu of the lists', '.list-pick'],
  ])('puts the cursor in the name of a new list from %s, not back on the button', async (_, trigger) => {
    const board = await connected()
    await board.get(trigger).trigger('click')
    const row = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(each => each.textContent.trim() === 'New list')
    await until(() => row() !== undefined, 'the menu')
    row()!.click()
    await until(() => row() === undefined, 'the menu to close')
    // The menu moves the focus a moment after it is gone.
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Name of the new list')
  })

  it('adds from the line above the board to the first status, with its day', async () => {
    const board = await connected()
    await board.get('.add-bar input').setValue('Mend the gate tomorrow')
    await board.get('.add-bar').trigger('submit')
    await until(() => cards(board, 'Not started').includes('Mend the gate'), 'the card in Not started')
    expect(column(board, 'Not started').get('.due-chip').text()).toBe('Tomorrow')
    expect((board.get('.add-bar input').element as HTMLInputElement).value).toBe('')
  })

  it('shows every status side by side on a phone too, with cards that move', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 899px)', addEventListener: () => undefined, removeEventListener: () => undefined }))
    const board = await connected()
    await addCard(board, 'Order seed potatoes')
    expect(board.get('.todo-card').classes()).toContain('movable')
    await dropCard(board, 'Order seed potatoes', 'Waiting')
    await until(() => cards(board, 'Waiting').includes('Order seed potatoes'), 'the card in Waiting')
  })

  it('adds to another list from the bar on a phone, and says where the to-do went', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 899px)', addEventListener: () => undefined, removeEventListener: () => undefined }))
    const board = await connected()
    for (const title of ['Garden', 'Studio']) {
      await board.get('.new-list').trigger('click')
      await board.get('.new-list-form input').setValue(title)
      await board.get('.new-list-form').trigger('submit')
      await until(() => heading(board) === title, `the list ${title} open`)
    }
    const field = board.get<HTMLInputElement>('.add-bar > input')
    const chip = (name: string) => board.findAll('.typing-chip').find(each => each.text().includes(name))!
    async function addIn(list: string, name: string) {
      field.element.focus()
      await until(() => board.find('.typing-bar').exists(), 'the bar above the keyboard')
      await board.get('.typing-chip[aria-label^="List"]').trigger('click')
      await board.findAll('.typing-panel [role="radio"]').find(each => each.text().includes(list))!.trigger('click')
      await field.setValue(name)
      await chip('Tomorrow').trigger('click')
      await board.get('.add-bar').trigger('submit')
    }
    await addIn('Studio', 'Mend the kiln')
    await until(() => cards(board, 'Not started').includes('Mend the kiln'), 'the card in the open list')
    expect(board.find('.move-note').exists()).toBe(false)
    await addIn('Garden', 'Mend the gate')
    await until(() => board.find('.move-note').exists(), 'the note')
    expect(board.get('.move-note').text()).toBe('Added “Mend the gate” to Garden')
    expect(cards(board, 'Not started')).toEqual(['Mend the kiln'])
    const stored = () => [...server.op.storage.resources.values()].map(each => each.body).find(body => body.includes('Mend the gate'))
    await until(() => stored() !== undefined, 'the stored to-do')
  })

  it('moves a card to Done when it is dropped there, and back with its tick', async () => {
    const board = await connected()
    await addCard(board, 'Dig over bed 2')
    await dropCard(board, 'Dig over bed 2', 'Done')
    await until(() => cards(board, 'Done').includes('Dig over bed 2'), 'the card in Done')
    expect(cards(board, 'Not started')).toEqual([])
    const stored = () => [...server.op.storage.resources.values()].map(each => each.body).find(body => body.includes('Dig over bed 2'))
    await until(() => JSON.parse(stored() ?? '{}').actionStatus === 'CompletedActionStatus', 'the stored status')
    await column(board, 'Done').get('.card-check').trigger('click')
    await until(() => cards(board, 'Not started').includes('Dig over bed 2'), 'the card back')
  })

  it('ticks a card off where it stands, and shows its details on one line without the persona', async () => {
    const board = await connected()
    await addCard(board, 'Dig over bed 2')
    const card = () => board.findAllComponents(TodoCard).find(each => each.get('.card-title').text() === 'Dig over bed 2')!
    expect(card().find('.card-details').exists()).toBe(false)
    expect(card().get('[role="checkbox"]').attributes()).toMatchObject({ 'aria-checked': 'false', 'aria-label': 'Done: Dig over bed 2' })
    await card().get('.card-title').trigger('click')
    await board.get('.star').trigger('click')
    await until(() => card().find('.card-star').exists(), 'the star')
    expect(card().get('.card-star').attributes('aria-label')).toBe('Starred')
    await card().get('[role="checkbox"]').trigger('click')
    await until(() => cards(board, 'Done').includes('Dig over bed 2'), 'the card in Done')
    expect(card().get('[role="checkbox"]').attributes('aria-checked')).toBe('true')
  })

  it('gives a list its own icon, on its page and in the sidebar', async () => {
    const board = await connected()
    expect(board.find('.page-icon').exists()).toBe(false)
    await board.get('.new-list').trigger('click')
    await board.get('.new-list-form input').setValue('Garden tasks')
    await board.get('.new-list-form').trigger('submit')
    expect(heading(board)).toBe('Garden tasks')
    expect(board.get('.page-icon').text()).toBe('🌱')
    expect(board.get('.list-item.current .list-nav-icon').text()).toBe('🌱')
  })

  it('opens a card in the same detail pane as a row', async () => {
    const board = await connected()
    await addCard(board, 'Borrow the long ladder')
    await column(board, 'Not started').get('.card-title').trigger('click')
    await until(() => board.find('.detail').exists(), 'the detail pane')
    expect((board.get('.detail .title-field').element as HTMLTextAreaElement | HTMLInputElement).value).toBe('Borrow the long ladder')
  })

  it('keeps the view the person chose for the next open', async () => {
    const board = await connected()
    await board.findAll('.view')[1]!.trigger('click')
    expect(board.find('.empty').exists()).toBe(true)
    expect(board.find('.columns').exists()).toBe(false)
    const again = open()
    await until(() => again.find('.board:not(.skeleton)').exists())
    expect(again.get('.view[aria-pressed="true"]').text()).toBe('List')
  })

  it('shows to-dos on the calendar and dates one when it is dropped on a day', async () => {
    const board = await connected()
    await addCard(board, 'Plant the garlic')
    await board.findAll('.view')[2]!.trigger('click')
    await until(() => board.find('.calendar').exists(), 'the calendar')
    expect(board.get('.calendar-undated .calendar-todo').text()).toBe('Plant the garlic')
    const day = board.findAll('.calendar-day:not(.outside)').find(each => each.get('.calendar-date').text() === '15')!
    await board.get('.calendar-undated .calendar-todo').trigger('dragstart')
    await day.trigger('dragover')
    await day.trigger('drop')
    const now = new Date()
    const wanted = new Date(now.getFullYear(), now.getMonth(), 15).toISOString()
    const stored = () => [...server.op.storage.resources.values()].map(each => each.body).find(body => body.includes('Plant the garlic'))
    await until(() => (JSON.parse(stored() ?? '{}') as { due?: string }).due === wanted, 'the stored due date')
    await until(() => day.findAll('.calendar-todo').some(each => each.text() === 'Plant the garlic'), 'the to-do on the 15th')
    expect(board.find('.calendar-undated').exists()).toBe(false)
  })

  it('groups the list by when, and opens it for someone who last looked at the week', async () => {
    window.localStorage.setItem('folio.tasks.view', 'week')
    const board = await connected()
    expect(board.get('.view[aria-pressed="true"]').text()).toBe('List')
    await add(board, 'Borrow the long ladder')
    for (const line of ['Water the beans today', 'Mow the lawn in 3 days', 'Prune the roses in 5 weeks']) {
      await board.get('.add-bar input').setValue(line)
      await board.get('.add-bar').trigger('submit')
    }
    await until(() => names(board).length === 4, 'the four to-dos')
    expect(board.findAll('.bucket').map(each => [each.attributes('aria-label'), each.get('.row-title').text()])).toEqual([
      ['Today', 'Water the beans'],
      ['This week', 'Mow the lawn'],
      ['Later', 'Prune the roses'],
      ['No day', 'Borrow the long ladder'],
    ])
  })

  it('opens the list another app links as the address after the hash', async () => {
    const board = await connected()
    const before = new Set(server.op.storage.resources.keys())
    await board.get('.new-list').trigger('click')
    await board.get('.new-list-form input').setValue('Garden tasks')
    await board.get('.new-list-form').trigger('submit')
    const made = () => [...server.op.storage.resources.entries()].find(([iri, each]) => each.kind === 'container' && !before.has(iri))?.[0]
    await until(() => made() !== undefined, 'the stored list')
    await until(() => board.findAll('.folio-pages .list-item').some(each => each.text().includes('Garden tasks')), 'the list in the sidebar')
    await board.findAll('.folio-pages .list-item').find(each => each.text().includes('Inbox'))!.trigger('click')
    expect(heading(board)).toBe('Inbox')
    // The copy on this device keeps the list under the key it was made with; the link names its address. Waiting for
    // that copy is what a slow machine does by itself, and why this test failed now and then (THU-706).
    await until(() => [...server.device.values.values()].some(each => each.includes(made()!)), 'the list in the copy on this device')
    address(`${ORIGIN}/tasks#${encodeURIComponent(made()!)}`)
    const again = open()
    await until(() => again.find('.board:not(.skeleton)').exists(), 'the to-dos')
    await until(() => heading(again) === 'Garden tasks', 'the linked list open')
  })

  it('opens the to-do that Find links from another part, in its list and also without the copy on this device', async () => {
    const board = await connected()
    await board.get('.new-list').trigger('click')
    await board.get('.new-list-form input').setValue('Garden tasks')
    await board.get('.new-list-form').trigger('submit')
    await until(() => heading(board) === 'Garden tasks', 'the new list')
    await board.get('.add-bar input').setValue('Order the glass')
    await board.get('.add-bar').trigger('submit')
    const made = () => [...server.op.storage.resources.entries()].find(([, each]) => String(each.body).includes('Order the glass'))?.[0]
    await until(() => made() !== undefined, 'the stored to-do')
    await until(() => [...server.device.values.values()].some(each => each.includes(made()!)), 'the to-do in the copy on this device')
    for (const known of [true, false]) {
      if (!known) server.device.values.clear()
      address(`${ORIGIN}/tasks#${encodeURIComponent(made()!)}`)
      const again = open()
      await until(() => again.find('.detail').exists(), 'the linked to-do open')
      expect(again.get<HTMLInputElement>('.detail [aria-label="Name of the to-do"]').element.value).toBe('Order the glass')
      expect(heading(again)).toBe('Garden tasks')
      again.unmount()
    }
  })

  it('names the open list in the address, and a linked to-do only while it is open', async () => {
    const board = await connected()
    await board.get('.new-list').trigger('click')
    await board.get('.new-list-form input').setValue('Garden tasks')
    await board.get('.new-list-form').trigger('submit')
    await until(() => heading(board) === 'Garden tasks', 'the new list')
    await until(() => window.location.hash !== '', 'the address of the list')
    const list = window.location.hash
    await board.get('.add-bar input').setValue('Order the glass')
    await board.get('.add-bar').trigger('submit')
    const made = () => [...server.op.storage.resources.entries()].find(([, each]) => String(each.body).includes('Order the glass'))?.[0]
    await until(() => made() !== undefined, 'the stored to-do')
    const reloaded = open()
    await until(() => reloaded.find('.todos h1').exists() && heading(reloaded) === 'Garden tasks', 'the list after a reload')
    address(`${ORIGIN}/tasks#${encodeURIComponent(made()!)}`)
    const linked = open()
    await until(() => linked.find('.detail').exists(), 'the linked to-do open')
    expect(window.location.hash).toBe(`#${encodeURIComponent(made()!)}`)
    await linked.get('.detail [aria-label="Close"]').trigger('click')
    expect(window.location.hash).toBe(list)
    await linked.findAll('.folio-side .list-item').find(each => each.text().startsWith('Inbox'))!.trigger('click')
    expect(window.location.hash).toBe('')
  })

  it('finds a to-do with that name before those that only say it in their note, and one that is open before one that is done', async () => {
    await connected()
    const inbox = JSON.parse(server.remembered.get(homes()[0]!)!) as { id: string }
    server.addFromElsewhere(inbox.id, 'Old glass away', { actionStatus: 'CompletedActionStatus' })
    for (let n = 0; n < 9; n++) server.addFromElsewhere(inbox.id, `Errand ${n}`, { description: 'Next to the glass.' })
    server.addFromElsewhere(inbox.id, 'Zinc and glass')
    const again = open()
    await until(() => again.text().includes('Zinc and glass'), 'the to-dos from elsewhere')
    expect((await inFind('glass')).slice(0, 3)).toEqual(['Zinc and glass, Inbox · Not started', 'Old glass away, Inbox · Done', expect.stringMatching(/^Errand \d, “Next to the glass.”$/)])
  })

  it('keeps the filter chosen on this device, and shows it on the button', async () => {
    window.localStorage.setItem('folio.tasks.arrange', JSON.stringify({ filter: 'done', sort: 'name' }))
    try {
      const board = await connected()
      expect(board.get('.show-pick').text()).toBe('Done')
      expect(board.get('.show-pick').attributes('aria-label')).toBe('Show: Done, by name')
      // A new to-do is not done yet, so adding one shows everything: it would be gone at once otherwise.
      await board.get('.add-bar input').setValue('Sort the seed tins')
      await board.get('.add-bar').trigger('submit')
      await until(() => [...server.op.storage.resources.values()].some(each => each.body.includes('Sort the seed tins')), 'the stored to-do')
      expect(cards(board, 'Not started')).toEqual(['Sort the seed tins'])
      expect(board.get('.show-pick').attributes('aria-label')).toBe('Show: All to-dos, by name')
    }
    finally {
      window.localStorage.removeItem('folio.tasks.arrange')
    }
  })
})

describe('Statuses (v55)', () => {
  beforeEach(() => window.localStorage.removeItem('folio.tasks.view'))

  const column = (board: VueWrapper, name: string) => board.findAll('.column').find(each => each.attributes('aria-label') === name)!
  const cards = (board: VueWrapper, name: string) => column(board, name).findAll('.todo-card .card-title').map(each => each.text())
  const bodies = () => [...server.op.storage.resources.values()].map(each => String(each.body))
  const statusBodies = () => bodies().filter(body => body.includes('"Status"')).map(body => JSON.parse(body) as Record<string, unknown>)

  /** A new, stored list with the board open on it, ready for its own statuses. */
  async function gardenList(): Promise<VueWrapper> {
    const board = await connected()
    await board.get('.new-list').trigger('click')
    await board.get('.new-list-form input').setValue('Garden tasks')
    await board.get('.new-list-form').trigger('submit')
    await until(() => board.find('.statuses-button').exists() && board.get('.statuses-button').attributes('disabled') === undefined, 'the list saved and the statuses read')
    return board
  }

  async function addCard(board: VueWrapper, status: string, name: string) {
    await column(board, status).get('.column-add').trigger('click')
    await board.get('.card-new input').setValue(name)
    await board.get('.card-new').trigger('submit')
    await until(() => cards(board, status).includes(name), `the card ${name}`)
  }

  it('stores a card dropped in In progress with its group, and stays not done for apps that read only that', async () => {
    const board = await connected()
    await addCard(board, 'Not started', 'Draft the seed order')
    await dropCard(board, 'Draft the seed order', 'In progress')
    await until(() => cards(board, 'In progress').includes('Draft the seed order'), 'the card in In progress')
    const stored = () => JSON.parse(bodies().find(body => body.includes('Draft the seed order')) ?? '{}') as Record<string, unknown>
    await until(() => stored().statusGroup === 'ActiveActionStatus', 'the stored group')
    expect(stored().actionStatus).toBe('PotentialActionStatus')
    expect(stored().status).toBeUndefined()
  })

  it('adds a to-do straight into a column', async () => {
    const board = await connected()
    await addCard(board, 'Waiting', 'Borrow the long ladder')
    const stored = () => JSON.parse(bodies().find(body => body.includes('Borrow the long ladder')) ?? '{}') as Record<string, unknown>
    await until(() => stored().statusGroup === 'WaitingActionStatus', 'the stored group')
    expect(stored().actionStatus).toBe('PotentialActionStatus')
    expect(cards(board, 'Waiting')).toEqual(['Borrow the long ladder'])
  })

  it('opens the filters that hide what is added in the Done column', async () => {
    const board = await connected()
    await pick(board, '.show-pick', 'Not done')
    await pick(board, '.when-pick', 'This week')
    await addCard(board, 'Done', 'Return the ladder')
    expect(board.find('.view-clear').exists()).toBe(false)
    expect(bodies().some(body => body.includes('Return the ladder') && body.includes('"due"'))).toBe(false)
  })

  it('shows a to-do another app wrote as 1.2.0 by its done flag', async () => {
    const board = await connected(20)
    const home = (await server.children(server.op.storage.root)).find(child => child.type.includes('Container'))!
    server.addFromElsewhere(home.id, 'Harvest the beans', { actionStatus: 'CompletedActionStatus' })
    await until(() => cards(board, 'Done').includes('Harvest the beans'), 'the to-do in Done')
    expect(cards(board, 'Not started')).not.toContain('Harvest the beans')
  })

  it('offers to change the statuses on the board of a list only', async () => {
    const board = await connected()
    expect(board.find('.statuses-button').exists()).toBe(false)
    await board.get('.new-list').trigger('click')
    await board.get('.new-list-form input').setValue('Garden tasks')
    await board.get('.new-list-form').trigger('submit')
    await until(() => board.find('.statuses-button').exists(), 'Statuses')
    await board.findAll('.view')[1]!.trigger('click')
    expect(board.find('.statuses-button').exists()).toBe(false)
  })

  it('adds a status in the dialog: the list keeps the four defaults and the new one in storage', async () => {
    const board = await gardenList()
    await addCard(board, 'Not started', 'Garlic in bed 2')
    await board.get('.statuses-button').trigger('click')
    const dialog = () => board.get('.status-editor')
    expect(dialog().get('.status-title .wide').text()).toBe('Statuses for Garden tasks')
    expect(dialog().findAll('.status-group-name').map(each => each.text())).toEqual(['Not started', 'In progress', 'Waiting', 'Done'])
    expect(dialog().findAll('.status-row .status-count').map(each => each.text())).toEqual(['1 to-do', '0 to-dos', '0 to-dos', '0 to-dos'])
    await dialog().findAll('.status-add')[1]!.trigger('click')
    await dialog().get('.status-add-form input').setValue('Planted')
    await dialog().get('.status-add-form').trigger('submit')
    await until(() => board.findAll('.column-name').map(name => name.text()).join() === 'Not started,In progress,Planted,Waiting,Done', 'the new column')
    // In progress now holds two columns, so the groups are named above them.
    expect(board.findAll('.band-name').map(band => band.text())).toEqual(['Not started', 'In progress', 'Waiting', 'Done'])
    await until(() => statusBodies().length === 5, 'five stored statuses')
    const planted = statusBodies().find(each => each.name === 'Planted')!
    expect(planted.group).toBe('ActiveActionStatus')
    expect(planted.position).toBe(1)
    const list = (await server.children(server.op.storage.root)).find(child => child.type.includes('Container'))!
    expect(statusBodies().every(each => typeof each.list === 'string' && (each.list as string).startsWith(`${BASE}/p/`))).toBe(true)
    expect(list).toBeDefined()
    await dialog().get('.status-done').trigger('click')
    expect(board.find('.status-editor').exists()).toBe(false)
  })

  it('links a to-do to the status it is dropped in, by the status address once stored', async () => {
    const board = await gardenList()
    await board.get('.statuses-button').trigger('click')
    await board.get('.status-editor').findAll('.status-add')[1]!.trigger('click')
    await board.get('.status-add-form input').setValue('Sowing')
    await board.get('.status-add-form').trigger('submit')
    await board.get('.status-done').trigger('click')
    await until(() => statusBodies().length === 5, 'five stored statuses')
    await addCard(board, 'Not started', 'Sow the broad beans')
    await dropCard(board, 'Sow the broad beans', 'Sowing')
    await until(() => cards(board, 'Sowing').includes('Sow the broad beans'), 'the card in Sowing')
    const stored = () => JSON.parse(bodies().find(body => body.includes('Sow the broad beans')) ?? '{}') as Record<string, unknown>
    const sowing = () => [...server.op.storage.resources.entries()].find(([, each]) => String(each.body).includes('"Sowing"'))?.[0]
    await until(() => sowing() !== undefined && stored().status === sowing(), 'the link to the stored status')
    expect(stored().statusGroup).toBe('ActiveActionStatus')
  })

  it('keeps a status of its list for a card put back in its own column among all lists', async () => {
    const board = await gardenList()
    await board.get('.statuses-button').trigger('click')
    await board.get('.status-editor').findAll('.status-add')[1]!.trigger('click')
    await board.get('.status-add-form input').setValue('Review')
    await board.get('.status-add-form').trigger('submit')
    await board.get('.status-done').trigger('click')
    await until(() => statusBodies().length === 5, 'five stored statuses')
    await addCard(board, 'Review', 'Read the seed list')
    const stored = () => JSON.parse(bodies().find(body => body.includes('Read the seed list')) ?? '{}') as Record<string, unknown>
    await until(() => typeof stored().status === 'string', 'the stored status')
    const before = stored().status
    await pick(board, '.list-pick', 'All lists')
    expect(cards(board, 'In progress')).toEqual(['Read the seed list'])
    server.sent.length = 0
    await dropCard(board, 'Read the seed list', 'In progress')
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(server.sent.filter(each => each.startsWith('PUT'))).toEqual([])
    expect(stored().status).toBe(before)
    // Another column is another status.
    await dropCard(board, 'Read the seed list', 'Waiting')
    await until(() => stored().statusGroup === 'WaitingActionStatus', 'the other group')
  })

  it('goes back to the default columns and offers Connect again when Hypersona refuses a status', async () => {
    server.refuseStatuses = true
    const board = await gardenList()
    await board.get('.statuses-button').trigger('click')
    await board.get('.status-editor').findAll('.status-add')[2]!.trigger('click')
    await board.get('.status-add-form input').setValue('Waiting on Anna')
    await board.get('.status-add-form').trigger('submit')
    await until(() => board.find('.status-unavailable').exists(), 'the refusal')
    expect(board.get('.status-unavailable').text()).toContain('Connect again')
    expect(board.get('.status-add').attributes('disabled')).toBeDefined()
    expect(board.findAll('.column-name').map(name => name.text())).toEqual(['Not started', 'In progress', 'Waiting', 'Done'])
    expect(board.find('.column-more').exists()).toBe(false)
    expect(statusBodies()).toEqual([])
  })
})

describe('The suite', () => {

  it('names itself after the part and asks for that part’s kinds only', async () => {
    server.config = { issuer: BASE, part: 'tasks', parts: PARTS }
    const board = await connected()
    expect(board.get('.folio-wordmark').text()).toBe('folio')
    expect(board.get('.folio-nav.current').text()).toBe('To-dos')
  })

  it('links the other parts as pages of this same app, which share its connection', async () => {
    server.config = { issuer: BASE, part: 'tasks', parts: PARTS }
    const board = await connected()
    const links = board.findAll('.folio-apps a').map(link => link.attributes('href'))
    expect(links).toEqual(['/', '/slides'])
    expect(board.get('.folio-label a').attributes('href')).toBe('/docs')
  })

  it('shows an app this copy does not serve as not available', async () => {
    const board = await connected()
    expect(board.findAll('.folio-apps a').map(each => each.text())).toEqual(['Home'])
    expect(board.findAll('.folio-apps .unavailable').map(each => each.text())).toEqual(['Slides', 'Memories'])
    expect(board.find('.folio-label a').exists()).toBe(false)
  })

  it('connects to the persona another app handed over, and takes it out of the address', async () => {
    let sent = ''
    address(`${ORIGIN}/?persona=${PERSONA}`)
    open(0, href => sent = href)
    await until(() => sent !== '', 'the trip to Hypersona')
    expect(window.location.search).toBe('')
    const pushed = server.op.pushed.get(new URL(sent).searchParams.get('request_uri')!)!
    expect(pushed.get('login_hint')).toBe(PERSONA)
  })

  it('ignores a handed-over persona that is not an id', async () => {
    address(`${ORIGIN}/?persona=${encodeURIComponent('<script>')}`)
    const welcome = open()
    await until(() => welcome.find('.welcome').exists())
    expect(window.location.search).toBe('')
  })

  it('opens Docs at /docs, and one consent names all of Folio', async () => {
    server.config = { issuer: BASE, parts: PARTS }
    address(`${ORIGIN}/docs`)
    const welcome = open()
    await until(() => welcome.find('.welcome').exists())
    expect(welcome.get('h1').text()).toBe('Your writing, in a place you own.')
    expect(welcome.get('.so-small').text()).toBe('Hypersona asks you first, and you can stop Folio any time.')
    expect(welcome.get('.so-part[aria-current="page"]').text()).toBe('Docs')
    expect(document.title).toBe('Folio Docs')
  })

  it('comes back to the part Connect started from, though Hypersona sends every part to the root', async () => {
    server.config = { issuer: BASE, parts: PARTS }
    address(`${ORIGIN}/slides`)
    let sent = ''
    const welcome = open(0, href => sent = href)
    await until(() => welcome.find('.welcome').exists())
    await welcome.get('button.connect').trigger('click')
    await until(() => sent !== '', 'the trip to Hypersona')
    const back = server.op.authorize(sent)
    expect(new URL(back).pathname).toBe('/')
    address(back)
    const app = open()
    await until(() => window.location.pathname === '/slides' && app.find('.part-slides').exists(), 'Slides again')
    expect(window.location.search).toBe('')
  })

  it('opens what a copied link names after Connect, and when a persona was handed over', async () => {
    server.config = { issuer: BASE, parts: PARTS }
    const named = encodeURIComponent(`${BASE}/p/other/r/7`)
    address(`${ORIGIN}/shared?persona=${PERSONA}#${named}`)
    let sent = ''
    open(0, href => sent = href)
    await until(() => sent !== '', 'the trip to Hypersona')
    expect(window.location.href).toBe(`${ORIGIN}/shared#${named}`)
    address(server.op.authorize(sent))
    const app = open()
    await until(() => window.location.pathname === '/shared' && app.find('.part-shared').exists(), 'Shared with you again')
    expect(window.location.href).toBe(`${ORIGIN}/shared#${named}`)
    expect(window.sessionStorage.getItem('folio.connect.at')).toBeNull()
  })

  it.each(['/', '/no-such-part'])('opens Home at %s, also after another part was open', async (path) => {
    server.config = { issuer: BASE, parts: PARTS }
    const board = await connected()
    expect(window.location.pathname).toBe('/tasks')
    expect(board.find('.part-tasks').exists()).toBe(true)
    board.unmount()
    app = undefined
    address(`${ORIGIN}${path}`)
    const home = open()
    await until(() => home.find('.part-home .home').exists(), 'Home')
    expect(window.location.pathname).toBe('/')
    expect(document.title).toBe('Folio')
  })

  /** A to-do deleted in Tasks, and Slides opened from there while the note with Undo still showed. */
  async function awayFromADelete(go?: (href: string) => void) {
    server.config = { issuer: BASE, parts: PARTS }
    const board = await connected()
    await add(board, 'Fresh basil for Sunday')
    const kept = () => [...server.op.storage.resources].filter(([, each]) => each.kind === 'data' && each.body.includes('Fresh basil'))
    const stored = () => kept().length
    await until(() => stored() === 1, 'the to-do stored')
    board.unmount()
    app = undefined
    // The browser left before the delete reached the copy on this device, so only the note is there.
    const [[path]] = kept() as [[string, unknown]]
    window.localStorage.setItem(heldKey('tasks', PERSONA), JSON.stringify({ [new URL(path, BASE).href]: Date.now() + UNDO_FOR }))
    address(`${ORIGIN}/slides`)
    const slides = open(0, go)
    await until(() => slides.find('.part-slides button.persona-switch').exists(), 'Slides')
    expect(stored()).toBe(1)
    return { slides, stored }
  }

  it('finishes a delete of Tasks when the person went to Slides while Undo showed (THU-1436)', async () => {
    const { slides, stored } = await awayFromADelete()
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 9000)
    app = undefined
    slides.unmount()
    open()
    await until(() => stored() === 0, 'the to-do deleted')
  })

  it('sends a delete of Tasks before a disconnect in Slides (THU-1436)', async () => {
    const { slides, stored } = await awayFromADelete()
    await slides.get('button.persona-switch').trigger('click')
    await slides.get('.menu-danger[role="menuitem"]').trigger('click')
    await until(() => slides.find('.welcome').exists(), 'the page before Connect')
    expect(stored()).toBe(0)
    expect(window.localStorage.getItem(heldKey('tasks', PERSONA))).toBeNull()
  })

  it('sends a delete of Tasks before the person picks another persona in Slides (THU-1436)', async () => {
    let sent = ''
    let there = 0
    const { slides, stored } = await awayFromADelete((href) => {
      sent = href
      there = stored()
    })
    await slides.get('button.persona-switch').trigger('click')
    await slides.findAll('[role="menuitem"]').find(item => item.text().includes('Switch persona'))!.trigger('click')
    await until(() => sent !== '', 'the trip to Hypersona')
    expect(there).toBe(0)
  })

  it('sends a delete of Tasks before a disconnect on Home (THU-1436)', async () => {
    const { slides, stored } = await awayFromADelete()
    slides.unmount()
    app = undefined
    address(`${ORIGIN}/`)
    const home = open()
    await until(() => home.find('.home').exists(), 'Home')
    await home.get('button.persona-switch').trigger('click')
    await home.get('.menu-danger[role="menuitem"]').trigger('click')
    await until(() => home.find('.welcome').exists(), 'the page before Connect')
    expect(stored()).toBe(0)
  })

  it('forgets the last words of a page on a disconnect, also when Folio opened on Tasks (THU-1435)', async () => {
    server.config = { issuer: BASE, parts: PARTS }
    const board = await connected()
    const { id } = (board.vm as unknown as { who: { id: string } }).who
    const notes = [leftKey(id), linesKey(id), basesKey(id), heldKey('tasks', id), heldKey('docs', id), heldKey('slides', id)]
    notes.forEach(note => server.remembered.set(note, '{}'))
    await board.get('button.persona-switch').trigger('click')
    await board.get('.menu-danger[role="menuitem"]').trigger('click')
    await until(() => board.find('.welcome').exists(), 'the page before Connect')
    expect(notes.filter(note => server.remembered.has(note))).toEqual([])
  })

  /** Opens every part once and answers the name of each copy they look for on this device. */
  async function everyPart(): Promise<string[]> {
    const looked = vi.spyOn(server.device, 'get')
    for (const part of ['home', 'tasks', 'docs', 'slides', 'memories', 'shared']) {
      app?.unmount()
      app = undefined
      address(`${ORIGIN}/${part === 'home' ? '' : part}`)
      const elsewhere = openCopies()
      const page = open()
      await until(() => page.find(`.part-${part} button.persona-switch`).exists(), part)
      // A copy opens a moment after its part does, the statuses after the to-dos.
      await new Promise(resolve => setTimeout(resolve, 100))
      // A disconnect looks in what is open and opens the rest itself, so both have to name a copy in the same way.
      const known = COPIES.filter(copy => copy.parts.some(each => each === part)).map(copy => `${copy.iri} ${copy.container}`)
      expect(known).toEqual(expect.arrayContaining(openCopies().filter(copy => !elsewhere.includes(copy)).map(copy => `${copy.iri} ${copy.container}`)))
    }
    const names = [...new Set(looked.mock.calls.map(([key]) => /^hypersona \[.*?\]/.exec(key)?.[0] ?? '').filter(Boolean))]
    looked.mockRestore()
    return names
  }

  /** Puts something in each copy, and a change that waits with it. */
  async function fill(names: string[]) {
    for (const name of names) {
      await server.device.set(name, JSON.stringify({ rows: [] }))
      await server.outbox.set(`${name}|tx:1`, '{}')
    }
  }

  async function disconnectIn(part: string): Promise<VueWrapper> {
    app?.unmount()
    app = undefined
    address(`${ORIGIN}/${part}`)
    const page = open()
    await until(() => page.find(`.part-${part} button.persona-switch`).exists(), part)
    await page.get('button.persona-switch').trigger('click')
    await page.get('.menu-danger[role="menuitem"]').trigger('click')
    await until(() => page.find('.welcome').exists(), 'the page before Connect')
    return page
  }

  it.each(['tasks', 'docs', 'slides', 'memories', 'shared'])('leaves nothing of any part on this device after a disconnect in %s', async (part) => {
    server.config = { issuer: BASE, parts: PARTS }
    await connected()
    const names = await everyPart()
    expect(names).toHaveLength(8)
    await fill(names)
    await disconnectIn(part)
    await until(() => server.remembered.get('folio.device') === undefined, 'everything gone')
    expect([...server.device.values.keys()]).toEqual([])
    expect([...server.outbox.values.keys()]).toEqual([])
  })

  /** Folio open in two tabs, the first one in Docs. What the second one says reaches the first when `hear` is called. */
  async function twoTabs() {
    server.config = { issuer: BASE, parts: PARTS }
    await connected()
    app!.unmount()
    address(`${ORIGIN}/docs`)
    const first = open()
    app = undefined
    await until(() => first.find('.part-docs button.persona-switch').exists(), 'Docs')
    const noted = vi.spyOn(server.remembered, 'set')
    await disconnectIn('tasks')
    await until(() => server.remembered.get('folio.device') === undefined, 'everything gone')
    const newValue = noted.mock.calls.filter(([key]) => key === 'folio.device').at(-1)![1]
    noted.mockRestore()
    const hear = () => window.dispatchEvent(new StorageEvent('storage', { key: 'folio.device', newValue }))
    return { first, hear }
  }

  it('follows a disconnect in another tab, and keeps nothing after it', async () => {
    const { first, hear } = await twoTabs()
    window.dispatchEvent(new StorageEvent('storage', { key: 'folio.device', newValue: JSON.stringify({ personas: [PERSONA] }) }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'folio.sidebar', newValue: 'hidden' }))
    expect(first.find('.part-docs').exists()).toBe(true)
    // What this tab had left before it heard of it.
    const notes = [leftKey(PERSONA), linesKey(PERSONA), basesKey(PERSONA), heldKey('tasks', PERSONA), heldKey('docs', PERSONA), heldKey('slides', PERSONA)]
    notes.forEach(note => server.remembered.set(note, '{}'))
    hear()
    await until(() => first.find('.welcome').exists(), 'the page before Connect')
    await until(() => !notes.some(note => server.remembered.has(note)), 'the notes gone')
    expect([...server.device.values.keys()]).toEqual([])
    first.unmount()
  })

  it('leaves a newer connection alone when it hears late of a disconnect in another tab', async () => {
    const { first, hear } = await twoTabs()
    app?.unmount()
    app = undefined
    address(`${ORIGIN}/tasks`)
    await connected()
    const names = await everyPart()
    await fill(names)
    app!.unmount()
    app = undefined
    const old = first.get('.part-docs button.persona-switch').element
    hear()
    await until(() => first.find('.part-docs button.persona-switch').exists() && first.get('.part-docs button.persona-switch').element !== old, 'Docs again')
    expect(names.filter(name => !server.device.values.has(name))).toEqual([])
    first.unmount()
  })

  it('forgets where the to-dos live and what was opened last, whichever part the person disconnects in', async () => {
    server.config = { issuer: BASE, parts: PARTS }
    await connected()
    await until(() => homes().length === 2, 'where the statuses live')
    for (const part of ['home', 'tasks', 'docs', 'slides', 'memories']) server.remembered.set(`folio.recent.${part}`, '[]')
    await disconnectIn('docs')
    await until(() => server.remembered.size === 0, 'nothing remembered')
    expect(homes()).toEqual([])
  })

  it('clears the personas the person worked in before, too', async () => {
    server.config = { issuer: BASE, parts: PARTS }
    await connected()
    const names = (await everyPart()).map(name => name.replace(PERSONA, 'persona-work'))
    await fill(names)
    server.remembered.set('folio.device', JSON.stringify({ personas: ['persona-work', PERSONA] }))
    server.remembered.set(leftKey('persona-work'), '{}')
    await disconnectIn('tasks')
    await until(() => server.remembered.get('folio.device') === undefined, 'everything gone')
    expect([...server.device.values.keys()]).toEqual([])
    expect(server.remembered.has(leftKey('persona-work'))).toBe(false)
  })

  it('remembers which personas it opened until a disconnect', async () => {
    server.config = { issuer: BASE, parts: PARTS }
    await connected()
    expect(JSON.parse(server.remembered.get('folio.device')!)).toEqual({ personas: [PERSONA], names: { [PERSONA]: 'Personal' } })
    server.remembered.set('folio.device', 'not json')
    await disconnectIn('tasks')
    await until(() => server.remembered.get('folio.device') === undefined, 'forgotten')
  })

  it('finishes a disconnect whose tab was closed too soon, before it opens anything', async () => {
    server.config = { issuer: BASE, parts: PARTS }
    await connected()
    const names = await everyPart()
    app!.unmount()
    app = undefined
    await until(() => server.outbox.values.size === 0, 'nothing on its way')
    await fill(names)
    server.remembered.set('folio.device', JSON.stringify({ personas: [PERSONA], leaving: true }))
    address(`${ORIGIN}/tasks`)
    const page = open()
    await until(() => page.find('.part-tasks button.persona-switch').exists(), 'Tasks')
    const docs = names.filter(name => !name.includes('/todo/'))
    expect(docs).toHaveLength(6)
    expect(docs.filter(name => server.device.values.has(name))).toEqual([])
    expect(server.outbox.values.size).toBe(0)
  })

  it('forgets who wrote the to-dos on a disconnect, also when Folio opened on Docs', async () => {
    server.config = { issuer: BASE, parts: PARTS }
    const board = await connected()
    board.unmount()
    app = undefined
    server.remembered.set(WRITERS_KEY, '{}')
    address(`${ORIGIN}/docs`)
    const docs = open()
    await until(() => docs.find('.part-docs button.persona-switch').exists(), 'Docs')
    await docs.get('button.persona-switch').trigger('click')
    await docs.get('.menu-danger[role="menuitem"]').trigger('click')
    await until(() => docs.find('.welcome').exists(), 'the page before Connect')
    expect(server.remembered.has(WRITERS_KEY)).toBe(false)
  })

  it('links Chronicle, an app of its own, with the persona in use so it connects to the same one', async () => {
    server.config = { issuer: BASE, part: 'tasks', parts: PARTS }
    const welcome = open()
    await until(() => welcome.find('.welcome').exists())
    expect(welcome.get('a.so-sibling').attributes('href')).toBe('https://chronicle.example/')
  })
})

describe('What is not sent yet before a disconnect (HYP-442)', () => {
  /** The dialog is rendered beside the app. */
  const dialog = () => document.body.querySelector<HTMLElement>('.unsent')
  const button = (label: string) => [...dialog()!.querySelectorAll('button')].find(each => each.textContent!.trim() === label)!
  const lines = () => [...dialog()!.querySelectorAll('li')].map(each => each.textContent!.trim())
  const asked = () => until(() => dialog() !== null, 'the question')
  const network = (online: boolean) => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online)
    server.network.online = online
    window.dispatchEvent(new Event(online ? 'online' : 'offline'))
  }
  const stored = (name: string) => [...server.op.storage.resources.values()].some(each => each.kind === 'data' && each.body.includes(name))
  const nothingHere = () => until(() => server.outbox.values.size === 0 && server.device.values.size === 0 && !server.remembered.has('folio.device'), 'nothing on this device')

  async function pressDisconnect(page: VueWrapper) {
    if (!page.find('.menu-danger[role="menuitem"]').exists()) await page.get('button.persona-switch').trigger('click')
    await page.get('.menu-danger[role="menuitem"]').trigger('click')
  }

  /** A to-do added without a network, in Tasks or before the person went to another part. */
  async function waiting(part = 'tasks'): Promise<VueWrapper> {
    server.config = { issuer: BASE, parts: PARTS }
    const board = await connected()
    network(false)
    await add(board, 'Buy bread')
    await until(() => server.outbox.values.size > 0, 'the change on this device')
    if (part === 'tasks') return board
    board.unmount()
    app = undefined
    address(`${ORIGIN}/${part}`)
    const page = open()
    await until(() => page.find('button.persona-switch').exists(), part)
    return page
  }

  it.each(['tasks', 'docs', 'slides', 'memories', ''])('asks in every part, and changes nothing when Folio stays connected: /%s', async (part) => {
    const page = await waiting(part)
    await pressDisconnect(page)
    await asked()
    expect(dialog()!.textContent).toContain('1 change isn’t sent yet')
    expect(dialog()!.textContent).toContain('You are offline, so Folio can’t send it.')
    expect(lines()).toEqual(['Buy breadNew to-do'])
    button('Keep Folio connected').click()
    await until(() => dialog() === null, 'the question gone')
    expect(page.find('.welcome').exists()).toBe(false)
    expect(server.outbox.values.size).toBeGreaterThan(0)
    network(true)
    server.network.notifyOnline()
  })

  it('leaves nothing on this device when the person disconnects anyway', async () => {
    const page = await waiting('memories')
    await pressDisconnect(page)
    await asked()
    button('Disconnect and lose it').click()
    await until(() => page.find('.welcome').exists(), 'the page before Connect')
    expect(dialog()).toBeNull()
    await nothingHere()
    expect(stored('Buy bread')).toBe(false)
  })

  it('sends and disconnects by itself when the network comes back while it asks', async () => {
    const page = await waiting('memories')
    await pressDisconnect(page)
    await asked()
    network(true)
    await until(() => page.find('.welcome').exists(), 'the page before Connect')
    expect(stored('Buy bread')).toBe(true)
    await nothingHere()
  })

  /** Holds every write until `release` is called, as a slow line does. */
  function slow() {
    let release!: () => void
    const gate = new Promise<void>(resolve => release = resolve)
    server.hold = (url, init) => ['POST', 'PUT', 'PATCH'].includes(init?.method ?? 'GET') && url.startsWith(`${BASE}/p/`) ? gate : undefined
    return release
  }

  it.each([
    ['Keep Folio connected', () => button('Keep Folio connected').click()],
    ['Esc', () => dialog()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))],
  ])('stays connected when the person chooses so while it still sends: %s', async (_, keep) => {
    const page = await waiting()
    await pressDisconnect(page)
    await asked()
    const release = slow()
    network(true)
    server.network.notifyOnline()
    await until(() => dialog()!.querySelector('.sending') !== null, 'sending again')
    keep()
    await until(() => dialog() === null, 'the question gone')
    release()
    await vi.waitFor(() => expect(stored('Buy bread')).toBe(true), { timeout: 5000 })
    await new Promise(resolve => setTimeout(resolve, 3200))
    expect(page.find('.welcome').exists()).toBe(false)
    expect(dialog()).toBeNull()
    // The next press counts again.
    await pressDisconnect(page)
    await until(() => page.find('.welcome').exists(), 'the page before Connect')
  }, 15_000)

  it('goes on sending on a slow line, and disconnects by itself once all is stored', async () => {
    server.config = { issuer: BASE, parts: PARTS }
    const board = await connected()
    const release = slow()
    await add(board, 'Buy bread')
    await pressDisconnect(board)
    await vi.waitFor(() => expect(dialog()).not.toBeNull(), { timeout: 5000 })
    expect(dialog()!.textContent).toContain('Folio could not send it just now.')
    release()
    await vi.waitFor(() => expect(board.find('.welcome').exists()).toBe(true), { timeout: 5000 })
    expect(stored('Buy bread')).toBe(true)
    expect(dialog()).toBeNull()
  }, 15_000)

  it('does not go on trying for words that only Docs can offer', async () => {
    server.config = { issuer: BASE, parts: PARTS }
    const board = await connected()
    server.remembered.set(leftKey(PERSONA), JSON.stringify({ 'a-page-of-this-device': { from: [''], mine: '# Shopping\n\nRope' } }))
    await pressDisconnect(board)
    await asked()
    expect(lines()).toEqual(['ShoppingNew page'])
    const looked = vi.spyOn(Device.prototype, 'unsent')
    await new Promise(resolve => setTimeout(resolve, 1500))
    expect(looked).not.toHaveBeenCalled()
  })

  it('sends a change of a closed part without a question', async () => {
    const page = await waiting('memories')
    network(true)
    await pressDisconnect(page)
    await until(() => page.find('.welcome').exists(), 'the page before Connect')
    expect(dialog()).toBeNull()
    expect(stored('Buy bread')).toBe(true)
  })

  it('still lets the person disconnect when it cannot look for what is not sent', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    server.config = { issuer: BASE, parts: PARTS }
    const board = await connected()
    vi.spyOn(Device.prototype, 'unsent').mockRejectedValue(new Error('broken'))
    await pressDisconnect(board)
    await asked()
    button('Disconnect').click()
    await until(() => board.find('.welcome').exists(), 'the page before Connect')
    await nothingHere()
    expect(dialog()).toBeNull()
  })

  it('counts what Hypersona did not take', async () => {
    server.config = { issuer: BASE, parts: PARTS }
    const board = await connected()
    server.refuseWrites = 403
    await add(board, 'Buy bread')
    await pressDisconnect(board)
    await asked()
    expect(dialog()!.textContent).toContain('Folio tried to send it, but Hypersona did not take it.')
    expect(lines()).toEqual(['Buy breadNew to-do'])
  })

  it('offers the other persona when the change was made there', async () => {
    const page = await waiting('memories')
    page.unmount()
    app = undefined
    network(true)
    // The person went on in another persona before the first one could send.
    server.pick('persona-work', 'Work')
    await server.store.removeItem([...(server as unknown as { kept: Map<string, string> }).kept.keys()][0]!)
    let sent = ''
    address(`${ORIGIN}/memories`)
    const welcome = open(0, href => sent = href)
    await until(() => welcome.find('button.connect').exists(), 'the page before Connect')
    await welcome.get('button.connect').trigger('click')
    await until(() => sent !== '', 'the trip to Hypersona')
    address(server.op.authorize(sent))
    sent = ''
    const work = open(0, href => sent = href)
    await until(() => work.find('button.persona-switch').exists(), 'Folio in Work')
    await pressDisconnect(work)
    await asked()
    expect(dialog()!.textContent).toContain('1 change waits in another persona')
    expect(dialog()!.textContent).toContain('You made it in Personal. Switch to Personal and Folio sends it.')
    button('Switch to Personal').click()
    await until(() => sent !== '', 'the trip to Hypersona')
    const pushed = server.op.pushed.get(new URL(sent).searchParams.get('request_uri')!)!
    expect(pushed.get('login_hint')).toBe(`${BASE}/p/${PERSONA}/storage`)
    expect(server.outbox.values.size).toBeGreaterThan(0)
  })
})
