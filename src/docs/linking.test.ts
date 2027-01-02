import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { TextSelection } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import { MemoryStore, Network } from '@/test/server'
import Editor from './Editor.vue'
import { garden } from './test/garden'
import { docsHarness } from './test/mount'
import { BASE } from './test/stand-in'

// Links from one page to another in Folio Docs as a whole (round v342), against the in-memory stand-in. What needs a real
// browser, such as Back and a key with the mouse, is in e2e/links.e2e.ts.

const DOCUMENT = 'https://hypersona.org/shapehub/docs/1.0.0#Document'
let wrapper: VueWrapper
let story: ReturnType<typeof garden>
/** The page "Paint and colours", and its link as a page stores it. */
let paint: string
let paintLink: string

beforeEach(() => {
  story = garden()
  const folder = [...story.server.resources.keys()].find(iri => story.server.body(`${iri}/meta`).includes('"Garden"'))
  paint = page(folder, 'Paint and colours', 'Samples are in the hall.\n')
  paintLink = `[Paint and colours](${paint})`
})
afterEach(() => {
  wrapper.unmount()
  window.localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function page(folder: string | undefined, title: string, text: string, mentions: string[] = []): string {
  const made = story.server.file(folder, text, 'text/markdown', [DOCUMENT])
  story.server.meta(made, `<${made}> <http://purl.org/dc/terms/conformsTo> <${DOCUMENT}> ; <http://purl.org/dc/terms/title> "${title}"${mentions.map(each => ` ; <https://schema.org/mentions> <${each}>`).join('')} .`)
  return made
}

async function settle() {
  for (let i = 0; i < 8; i++) {
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve, 5))
  }
}
async function until(there: () => boolean) {
  for (let i = 0; i < 200 && !there(); i++) await settle()
  expect(there()).toBe(true)
}

async function open(at: string, shows: string, refreshEvery = 0) {
  window.location.hash = encodeURIComponent(at)
  const leaderElection = { requestLeadership: async () => true, releaseLeadership: () => undefined, isLeader: () => true, onLeadershipChange: () => () => undefined }
  const sync = { store: new MemoryStore(), outbox: new MemoryStore(), onlineDetector: new Network(), live: false, refreshEvery, leaderElection, broadcast: false }
  wrapper = mount(docsHarness(story.server.fetch, sync).Harness, { attachTo: document.body })
  await until(() => wrapper.find(shows).exists())
  await settle()
}

const view = () => (wrapper.findComponent(Editor).vm as unknown as { view: () => EditorView }).view()
const title = () => wrapper.find('.page-title').text()
/** Types at the caret as a keyboard does, letter by letter. */
async function type(text: string) {
  for (const letter of text) {
    const { from, to } = view().state.selection
    const insert = () => view().state.tr.insertText(letter, from, to)
    if (view().someProp('handleTextInput', handle => handle(view(), from, to, letter, insert)) !== true) view().dispatch(insert())
  }
  await settle()
}
const press = (key: string) => view().someProp('handleKeyDown', handle => handle(view(), new KeyboardEvent('keydown', { key })))
/** Puts the caret at the end of the block that holds these words. */
function caretAfter(words: string) {
  let at = 0
  view().state.doc.descendants((node, pos) => { if (node.isTextblock && node.textContent.includes(words)) at = pos + 1 + node.content.size })
  view().focus()
  view().dispatch(view().state.tr.setSelection(TextSelection.create(view().state.doc, at)))
}
const choices = () => wrapper.findAll('.at-menu [role=option]').map(each => each.find('.at-name').text())
const inMenu = async (name: string) => {
  await wrapper.find('.more .icon-button').trigger('click')
  await wrapper.findAll('[role=menuitem]').find(item => item.text().startsWith(name))!.trigger('click')
  await settle()
}

describe('The list under an @', () => {
  it('links the page that is chosen, and a press on it opens that page, in a new tab with Ctrl or Cmd', async () => {
    await open(story.plan, '.tc-del')
    caretAfter('potatoes')
    await type(' See @pai')
    expect(choices()).toEqual(['Paint and colours'])
    press('Enter')
    await settle()
    expect(wrapper.find('.at-menu').exists()).toBe(false)
    await until(() => story.server.body(story.plan).includes(`See ${paintLink}`))

    const chip = () => wrapper.find(`.ProseMirror a[href="${paint}"]`)
    const aside = vi.spyOn(window, 'open').mockReturnValue(null)
    for (const keys of [{ ctrlKey: true }, { metaKey: true }]) {
      // The press before the click chose the paragraph, as the editor does with one of these keys.
      view().dispatch(view().state.tr.setSelection(TextSelection.create(view().state.doc, 1, 5)))
      await chip().trigger('click', keys)
    }
    expect(aside.mock.calls).toEqual([0, 1].map(() => [expect.stringMatching(new RegExp(`#${encodeURIComponent(paint)}$`)), '_blank', 'noopener']))
    // Words that are chosen stay chosen with a plain press.
    await chip().trigger('click')
    expect(title()).toBe('Garden plan for spring')
    caretAfter('potatoes')
    await chip().trigger('click')
    await until(() => title() === 'Paint and colours')
    window.history.replaceState(null, '', `#${encodeURIComponent(story.plan)}`)
    window.dispatchEvent(new PopStateEvent('popstate'))
    await until(() => title() === 'Garden plan for spring')
    // An address that is no valid text leaves the page, and its name in the tab, as they are.
    window.history.replaceState(null, '', '#%E0%A4%A')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(title()).toBe('Garden plan for spring')
    expect(window.location.hash).toBe(`#${encodeURIComponent(story.plan)}`)
  })

  it('has the people too, and closes with Escape and with the press of a person', async () => {
    await open(story.plan, '.tc-del')
    caretAfter('potatoes')
    await type(' @')
    expect(choices()).toContain('Jonas Willems')
    press('Escape')
    await settle()
    expect(wrapper.find('.at-menu').exists()).toBe(false)
    await type(' @jon')
    await wrapper.find('.at-menu [role=option]').trigger('click')
    await until(() => /\[Jonas Willems\]\(http/.test(story.server.body(story.plan)))
  })

  it('opens from Link to a page in the / menu', async () => {
    await open(paint, '.ProseMirror p')
    caretAfter('hall')
    view().dispatch(view().state.tr.split(view().state.selection.from).insertText('/link to a p'))
    await settle()
    press('Enter')
    await settle()
    expect(choices()).toContain('Garden plan for spring')
  })

  it('does not open in the name of a toggle or in code, which hold no links', async () => {
    const at = page(undefined, 'Toggles', '<details>\n<summary>More</summary>\n\nInside.\n\n</details>\n\n```\nlet a\n```\n')
    await open(at, '.ProseMirror pre')
    for (const words of ['More', 'let a']) {
      caretAfter(words)
      await type(' @pai')
      expect(view().state.selection.$from.parent.textContent).toBe(`${words} @pai`)
      expect(wrapper.find('.at-menu').exists()).toBe(false)
      expect(press('Enter')).not.toBe(undefined)
    }
    caretAfter('Inside')
    await type(' @pai')
    expect(choices()).toEqual(['Paint and colours'])
  })
})

describe('The menu of a page', () => {
  it('copies the address, which pasted in a page is a link to that page', async () => {
    const copied: string[] = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => void copied.push(text) } })
    await open(paint, '.ProseMirror p')
    await inMenu('Copy link')
    expect(wrapper.find('.docs-toast').text()).toBe('Link copied')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'C', ctrlKey: true, shiftKey: true }))
    await settle()
    expect(copied).toEqual([0, 1].map(() => expect.stringMatching(new RegExp(`#${encodeURIComponent(paint)}$`))))

    await wrapper.findAll('.page-link').find(each => each.text().includes('Garden plan'))!.trigger('click')
    await until(() => title() === 'Garden plan for spring' && wrapper.find('.tc-del').exists())
    caretAfter('potatoes')
    const paste = Object.assign(new Event('paste'), { clipboardData: { getData: () => `${copied[0]}\n` } }) as unknown as ClipboardEvent
    expect(view().someProp('handlePaste', handle => handle(view(), paste, view().state.doc.slice(0, 0), false))).toBe(true)
    await until(() => story.server.body(story.plan).includes(paintLink))
  })

  it('says nothing was copied by saying nothing when the browser refuses', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('refused')) } })
    await open(paint, '.ProseMirror p')
    await inMenu('Copy link')
    expect(wrapper.find('.docs-toast').exists()).toBe(false)
  })

  it('opens what each of its lines says', async () => {
    await open(paint, '.ProseMirror p')
    await inMenu('Link to-dos')
    expect(document.body.textContent).toContain('Garden tasks')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await inMenu('Rename')
    expect(wrapper.find('textarea.page-title').exists()).toBe(true)
    await inMenu('Delete')
    await until(() => !wrapper.findAll('.page-link').some(each => each.text().includes('Paint and colours')))
  })
})

describe('A to-do line with a link to a page, whose to-do gets another name elsewhere', () => {
  it.each([
    ['Ask Anna for two samples', (todo: string) => `[Ask Anna for two samples](${todo})`],
    ['Read the colours', (todo: string) => `[Read the colours](${todo})`],
    ['Read Paint and coloursets', (todo: string) => `[Read Paint and coloursets](${todo})`],
    ['Read Paint and colours today', (todo: string, link: string) => `[Read](${todo}) ${link} [today](${todo})`],
    ['First Paint and colours', (todo: string, link: string) => `[First](${todo}) ${link}`],
  ])('"%s" keeps the link only where it says the whole title', async (name, line) => {
    const todo = story.todos[3]!
    const at = page(undefined, 'Jobs', `- [ ] [Read](${todo}) ${paintLink}\n`, [todo])
    story.server.change(todo, { body: String(story.server.body(todo)).replace('Fix the rain barrel tap', name) })
    await open(at, 'li.todo-linked')
    await until(() => view().state.doc.textContent === name)
    caretAfter(name)
    view().dispatch(view().state.tr.insertText('Also.', view().state.doc.content.size))
    await until(() => story.server.body(at).includes(`- [ ] ${line(todo, paintLink)}\n`))
    expect(story.server.body(todo)).toContain(`"${name}"`)
  })

  const shop = '[the shop](https://shop.example/a)'
  const anna = () => `[Anna Peeters](${story.anna})`
  it.each([
    ['a link to the web', (todo: string) => `[Call](${todo}) ${shop} [today](${todo})`, 'Call the shop tomorrow', (todo: string) => `[Call](${todo}) ${shop} [tomorrow](${todo})`],
    ['a person', (todo: string) => `[Ask](${todo}) ${anna()} [today](${todo})`, 'Ask Anna Peeters tomorrow', (todo: string) => `[Ask](${todo}) ${anna()} [tomorrow](${todo})`],
    ['a link to the web beside a page that goes', (todo: string) => `[Call](${todo}) ${shop} [about](${todo}) ${paintLink}`, 'Call the shop about the colours', (todo: string) => `[Call](${todo}) ${shop} [about the colours](${todo})`],
  ])('keeps %s where its words stay', async (_, before, name, after) => {
    const todo = story.todos[3]!
    const at = page(undefined, 'Jobs', `- [ ] ${before(todo)}\n`, [todo])
    story.server.change(todo, { body: String(story.server.body(todo)).replace('Fix the rain barrel tap', name) })
    await open(at, 'li.todo-linked')
    await until(() => view().state.doc.textContent === name)
    view().dispatch(view().state.tr.insertText('Also.', view().state.doc.content.size))
    await until(() => story.server.body(at).includes(`- [ ] ${after(todo)}\n`))
  })

  it('names the to-do and not the page when the new name is the title, and a tick still reaches the to-do', async () => {
    const todo = story.todos[3]!
    const at = page(undefined, 'Jobs', `- [ ] [Read](${todo}) ${paintLink}\n`, [todo])
    story.server.change(todo, { body: String(story.server.body(todo)).replace('Fix the rain barrel tap', 'Paint and colours') })
    await open(at, 'li.todo-linked')
    await until(() => view().state.doc.textContent === 'Paint and colours')
    view().dispatch(view().state.tr.insertText('Also.', view().state.doc.content.size))
    await until(() => story.server.body(at).includes(`- [ ] [Paint and colours](${todo})\n`))
    expect(wrapper!.find('li.todo-linked').exists()).toBe(true)
  })
})

it('a link to a page of someone else goes on to where Folio shows what others share', async () => {
  const sent = vi.spyOn(window.location, 'replace').mockImplementation(() => undefined)
  const theirs = `${BASE}/p/persona-2/r/garden`
  window.location.hash = encodeURIComponent(theirs)
  wrapper = mount(docsHarness(story.server.fetch).Harness, { attachTo: document.body })
  await settle()
  expect(sent.mock.calls).toEqual([[`/shared#${encodeURIComponent(theirs)}`]])
  window.dispatchEvent(new PopStateEvent('popstate'))
  expect(sent).toHaveBeenCalledTimes(2)
})
