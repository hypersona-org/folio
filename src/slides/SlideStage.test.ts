import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { defineComponent, h, onMounted, onUpdated, ref } from 'vue'
import SlideStage from './SlideStage.vue'
import { parseDeck } from './deck'
import { renderDeck } from './render'

const DECK = '---\nmarp: true\n---\n\n## Where we are\n\n- What we finished\n- What comes next\n\nOne line under it.\n'

let wrapper: VueWrapper | undefined
afterEach(() => wrapper?.unmount())

/** The slide drawn in the page itself: the test DOM has no document inside a frame. */
let hit: string | undefined
const SlideFrame = defineComponent({
  name: 'SlideFrame',
  props: { slide: { type: String, default: '' } },
  emits: ['drawn'],
  setup(props, { emit, expose }) {
    const root = ref<HTMLElement>()
    const draw = () => {
      root.value!.innerHTML = props.slide
      emit('drawn')
    }
    let shown: string | undefined
    const again = () => {
      if (shown === props.slide) return
      shown = props.slide
      draw()
    }
    onMounted(again)
    onUpdated(again)
    expose({
      draw,
      box: () => ({ left: 0, top: 0 }),
      doc: () => ({
        querySelectorAll: (selector: string) => root.value!.querySelectorAll(selector),
        elementFromPoint: () => hit === undefined ? null : [...root.value!.querySelectorAll('[data-lines]')].find(el => el.textContent.includes(hit!)),
      }),
    })
    return () => h('div', { ref: root, class: 'slide', key: 'slide', title: String(props.slide.length) })
  },
})

function stage(markdown = DECK, options: { phone?: boolean, waiting?: boolean } = {}) {
  const text = ref(markdown)
  const at = ref(0)
  let waited = 0
  const Host = defineComponent(() => () => h(SlideStage, {
    ref: 'stage', css: '', slide: renderDeck(text.value).slides[at.value], media: new Map(), label: `Slide ${at.value + 1}`, markdown: text.value, ...options,
    onWrite: (next: string) => { text.value = next }, onWaiting: () => { waited++ },
  }))
  const w = mount(Host, { attachTo: document.body, global: { stubs: { SlideFrame } } })
  wrapper = w
  const field = () => w.find<HTMLTextAreaElement>('textarea')
  return {
    w,
    text,
    at,
    field,
    stage: () => (w.vm.$refs as { stage: InstanceType<typeof SlideStage> }).stage,
    waited: () => waited,
    slide: () => parseDeck(text.value).slides[0]!.text.trim(),
    press: async (words: string) => { hit = words; await w.find('.stage-press').trigger('click', { detail: 1 }); await flushPromises() },
    key: async (name: string, more = {}) => { await field().trigger('keydown', { key: name, ...more }); await flushPromises() },
    type: async (words: string) => { await field().setValue(words); await flushPromises() },
  }
}

describe('typing on a slide', () => {
  it('opens the words that were pressed and writes them into the Markdown as they come', async () => {
    const s = stage()
    await s.press('What we finished')
    expect(s.field().element.value).toBe('What we finished')
    await s.type('What we did')
    expect(s.slide()).toBe('## Where we are\n\n- What we did\n- What comes next\n\nOne line under it.')
    await s.type('What we did *')
    expect(s.field().element.value).toBe('What we did *')
  })

  it('starts with Enter on the slide, goes on with Tab and ends with Escape', async () => {
    const s = stage()
    await s.w.find('.stage-press').trigger('click')
    await flushPromises()
    expect(s.field().element.value).toBe('Where we are')
    await s.key('Tab')
    expect(s.field().element.value).toBe('What we finished')
    await s.key('Tab', { shiftKey: true })
    expect(s.field().element.value).toBe('Where we are')
    await s.key('Escape')
    expect(s.field().exists()).toBe(false)
    expect(document.activeElement).toBe(s.w.find('.stage-press').element)
    expect(s.text.value).toBe(DECK)
  })

  it('makes a new point with Enter, and takes an empty one away with Backspace', async () => {
    const s = stage()
    await s.press('What we finished')
    s.field().element.setSelectionRange(16, 16)
    await s.key('Enter')
    expect(s.field().element.value).toBe('')
    await s.type('A new point')
    expect(s.slide()).toContain('- What we finished\n- A new point\n- What comes next')
    await s.key('Enter')
    await s.key('Backspace')
    expect(s.field().element.value).toBe('A new point')
    expect(s.slide()).toContain('- What we finished\n- A new point\n- What comes next')
  })

  it('takes a line that was emptied off the slide, and keeps the place of a title', async () => {
    const s = stage()
    await s.press('One line')
    await s.type('')
    expect(s.slide()).toContain('One line under it.')
    await s.key('Escape')
    expect(s.slide()).toBe('## Where we are\n\n- What we finished\n- What comes next')
    await s.press('Where we are')
    await s.type('')
    await s.key('Escape')
    expect(s.slide()).toMatch(/^##\s*\n/)
    expect(s.w.find('.slide').text()).toContain('Title')
  })

  it('makes the picked words bold, and plain again', async () => {
    const s = stage()
    await s.press('What comes next')
    s.field().element.setSelectionRange(5, 10)
    await s.key('b', { ctrlKey: true })
    expect(s.slide()).toContain('- What **comes** next')
    s.field().element.setSelectionRange(5, 14)
    await s.key('b', { ctrlKey: true })
    expect(s.slide()).toContain('- What comes next')
  })

  it('stops when the words themselves change elsewhere, and writes nothing over them', async () => {
    const s = stage()
    await s.press('What we finished')
    s.text.value = DECK.replace('What we finished', 'What Claude finished')
    await flushPromises()
    expect(s.field().exists()).toBe(false)
    expect(s.slide()).toContain('- What Claude finished')
  })

  it('goes on with the typing when something else in the deck changes elsewhere', async () => {
    const s = stage()
    await s.press('What comes next')
    await s.type('What comes')
    s.text.value = s.text.value.replace('- What we finished\n', '- What Claude did\n- What we finished\n').replace('Where we are', 'Where we stand')
    await flushPromises()
    expect(s.field().element.value).toBe('What comes')
    expect(document.activeElement).toBe(s.field().element)
    await s.type('What comes after')
    expect(s.slide()).toBe('## Where we stand\n\n- What Claude did\n- What we finished\n- What comes after\n\nOne line under it.')
  })

  it('stays with its words when their slide gets another number, and ends on another slide', async () => {
    const s = stage(`${DECK}\n---\n\n## The plan\n`)
    s.at.value = 1
    await flushPromises()
    await s.press('The plan')
    s.text.value = s.text.value.replace('## Where we are', '# New first\n\n---\n\n## Where we are')
    s.at.value = 2
    await flushPromises()
    await s.type('The plan for May')
    expect(s.text.value).toContain('## The plan for May\n')
    s.at.value = 1
    await flushPromises()
    expect(s.field().exists()).toBe(false)
    // Another slide shows in its place: the field does not stay behind on it.
    await s.press('What we finished')
    s.text.value = `---\nmarp: true\n---\n\n# One more\n\n---\n\n${s.text.value.slice(s.text.value.indexOf('# New first'))}`
    await flushPromises()
    expect(s.field().exists()).toBe(false)
  })

  it('waits while the slide shows a suggestion', async () => {
    const s = stage(DECK, { waiting: true })
    await s.press('What we finished')
    expect(s.field().exists()).toBe(false)
    expect(s.waited()).toBe(1)
  })

  it('types on the slide itself on a phone, in letters that Safari does not zoom in on', async () => {
    const s = stage(DECK, { phone: true })
    await s.press('What we finished')
    expect(s.w.find('.stage-box textarea').exists()).toBe(true)
    expect(s.w.find('.stage-near.on').exists()).toBe(true)
    await s.type('What we did')
    s.stage().finish()
    await flushPromises()
    expect(s.field().exists()).toBe(false)
    expect(s.slide()).toContain('- What we did')
  })

  it('draws small letters in a field of 16 px, as much smaller as the slide is', async () => {
    const s = stage(DECK, { phone: true })
    const words = s.w.find<HTMLElement>('.slide p').element
    words.style.fontSize = '8px'
    // The test DOM lays nothing out: inside the drawing of a slide a paragraph has no width at all there.
    Object.defineProperty(words, 'offsetWidth', { value: 0 })
    await s.press('One line')
    const { style } = s.field().element
    expect([style.fontSize, style.transform]).toEqual(['16px', 'scale(0.5)'])
  })

  describe('with the bar of a phone', () => {
    it('says what the words are, and turns a paragraph into a point and back', async () => {
      const s = stage(DECK, { phone: true })
      expect(s.stage().typing).toBeUndefined()
      await s.press('Where we are')
      expect(s.stage().typing).toEqual({ kind: 'heading', list: false, undo: false })
      s.stage().list()
      await s.press('One line')
      s.stage().list()
      await flushPromises()
      expect(s.slide()).toContain('- What comes next\n- One line under it.')
      expect(s.stage().typing).toEqual({ kind: 'item', list: true, undo: true })
      await s.type('One point')
      expect(s.slide()).toContain('- What comes next\n- One point')
      s.stage().list()
      await flushPromises()
      expect(s.slide()).toContain('- What comes next\n\nOne point')
    })

    it('takes back what was typed in one go, a mark, a new point and a list, one by one', async () => {
      const s = stage(DECK, { phone: true })
      const was = [s.slide()]
      await s.press('What we finished')
      await s.type('What we d')
      await s.type('What we did')
      was.push(s.slide())
      s.field().element.setSelectionRange(0, 4)
      s.stage().mark('**')
      await flushPromises()
      expect(s.slide()).toContain('- **What** we did')
      was.push(s.slide())
      s.field().element.setSelectionRange(8, 8)
      await s.key('Enter')
      expect(s.slide()).toContain('- **What**\n- we did')
      was.push(s.slide())
      s.stage().list()
      await flushPromises()
      for (const slide of was.reverse()) {
        expect(s.stage().typing?.undo).toBe(true)
        await s.stage().undo()
        await flushPromises()
        expect(s.slide()).toBe(slide)
        expect(slide).toContain(`- ${s.field().element.value}`)
      }
      expect(s.stage().typing?.undo).toBe(false)
      await s.stage().undo()
      expect(s.slide()).toBe(was.at(-1))
    })

    it('puts the caret back where the change was', async () => {
      const s = stage(DECK, { phone: true })
      await s.press('What we finished')
      await s.type('What we have finished')
      await s.stage().undo()
      expect(s.field().element.selectionStart).toBe('What we '.length)
    })

    it('takes nothing back on another slide, and nothing later on the slide itself', async () => {
      const s = stage(`${DECK}\n\n---\n\n## Second\n`, { phone: true })
      await s.press('What we finished')
      await s.type('What we did')
      await s.key('Escape')
      const now = s.text.value
      s.at.value = 1
      await flushPromises()
      await s.w.find('.stage-press').trigger('click')
      await flushPromises()
      expect(s.stage().typing?.undo).toBe(false)
      await s.stage().undo()
      expect(s.text.value).toBe(now)
      await s.type('Another title')
      await s.stage().undo()
      expect(s.text.value).toBe(now)
    })

    it('does not take back over a change from elsewhere', async () => {
      const s = stage(DECK, { phone: true })
      await s.press('What we finished')
      await s.type('What we did')
      s.text.value = s.text.value.replace('What comes next', 'What Claude wrote')
      await flushPromises()
      expect(s.field().element.value).toBe('What we did')
      expect(s.stage().typing?.undo).toBe(false)
      await s.type('What we did today')
      await s.stage().undo()
      expect(s.slide()).toContain('- What we did\n- What Claude wrote')
    })
  })
})
