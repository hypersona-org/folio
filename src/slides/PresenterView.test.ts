import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import PresentMode from './PresentMode.vue'
import { parseDeck } from './deck'
import { opensWindows } from './test/window'

const { slides } = parseDeck(`# One

<!-- Say hello.

Then wait. -->

---

# Two

---

# Three
`)

let wrapper: VueWrapper | undefined
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** Presents the deck with the notes, and with the second window unless `alone`. */
async function present(props: { start?: number, alone?: boolean, phone?: boolean, blocked?: boolean } = {}) {
  const windows = opensWindows(props.blocked)
  wrapper = mount(PresentMode, {
    props: { css: '', drawn: ['one', 'two', 'three'], slides, title: 'Deck', media: new Map(), start: props.start ?? 0, phone: props.phone ?? false },
    attachTo: document.body,
    // The test DOM loads no frames: the stub shows which slide it was given.
    global: { stubs: { SlideFrame: { props: ['slide', 'label'], template: '<i class="frame">{{ slide }}</i>' } } },
  })
  await button(wrapper, props.alone || props.phone ? 'Notes' : 'Second window').trigger('click')
  return { w: wrapper, ...windows }
}

const count = (w: VueWrapper) => w.find('.clock + .small').text()
const shown = (doc: Document) => doc.querySelector('.room')?.textContent
const button = (w: VueWrapper, name: string) => w.findAll('button').find(b => b.text() === name || b.attributes('aria-label') === name)!

async function press(key: string, target: EventTarget = window, init: KeyboardEventInit = {}) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
  await nextTick()
}

describe('presenting with the notes', () => {
  it('shows this slide, the next one and the notes, and shows the audience the slide alone', async () => {
    const { w, opened } = await present()
    await nextTick()
    expect(w.find('.now').text()).toBe('one')
    expect(w.find('.next-slide').text()).toBe('two')
    expect(w.findAll('.words p').map(p => p.text())).toEqual(['Say hello.', 'Then wait.'])
    expect(shown(opened[0]!.document)).toBe('one')
    expect(opened[0]!.document.body.textContent).not.toContain('Say hello')
  })

  it('moves the audience along with its buttons and keys, and with keys pressed in the audience window', async () => {
    const { w, opened } = await present()
    const doc = opened[0]!.document
    await button(w, 'Next slide').trigger('click')
    expect(shown(doc)).toBe('two')
    expect(doc.querySelector('.hint')).toBeNull()
    expect(w.find('.none').text()).toBe('No notes for this one.')
    await press('ArrowRight')
    expect(shown(doc)).toBe('three')
    expect(w.find('.over').text()).toBe('That was the last one.')
    expect(button(w, 'Next slide').attributes('disabled')).toBeDefined()
    await press('PageUp', opened[0]!)
    expect(count(w)).toBe('Slide 2 of 3')
    await button(w, 'Previous slide').trigger('click')
    expect(shown(doc)).toBe('one')
  })

  it('leaves the shortcuts of the browser alone, and space on a button to that button', async () => {
    const { w } = await present()
    await press('ArrowRight', window, { altKey: true })
    await press(' ', button(w, 'Pause').element)
    expect(count(w)).toBe('Slide 1 of 3')
    await press(' ')
    expect(count(w)).toBe('Slide 2 of 3')
  })

  it('says when the audience window was closed, and opens it again at this slide', async () => {
    const { w, opened } = await present({ start: 1 })
    expect(w.find('.audience').text()).toBe('The slides are in the second window.')
    opened[0]!.closed = true
    await vi.advanceTimersByTimeAsync(600)
    expect(w.find('.audience').text()).toContain('The second window is closed.')
    await button(w, 'Second window').trigger('click')
    expect(w.find('.audience').text()).toBe('The slides are in the second window.')
    expect(shown(opened[1]!.document)).toBe('two')
    await press('ArrowRight', opened[1]!)
    expect(count(w)).toBe('Slide 3 of 3')
  })

  it('works without the audience window when the browser blocks it', async () => {
    const { w } = await present({ blocked: true })
    expect(w.find('.audience').text()).toContain('The second window is closed.')
    expect(w.find('.now').text()).toBe('one')
  })

  it('times the talk, pauses, goes on and starts again', async () => {
    const { w } = await present()
    const clock = () => w.find('.clock').text()
    expect(clock()).toBe('00:00')
    await vi.advanceTimersByTimeAsync(65_000)
    expect(clock()).toBe('01:05')
    await button(w, 'Pause').trigger('click')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(clock()).toBe('01:05')
    await button(w, 'Go on').trigger('click')
    await vi.advanceTimersByTimeAsync(5_000)
    expect(clock()).toBe('01:10')
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(clock()).toBe('01:01:10')
    await button(w, 'Restart').trigger('click')
    expect(clock()).toBe('00:00')
    await vi.advanceTimersByTimeAsync(2_000)
    expect(clock()).toBe('00:02')
  })

  it('stays at zero when it starts again while paused', async () => {
    const { w } = await present()
    await vi.advanceTimersByTimeAsync(3_000)
    await button(w, 'Pause').trigger('click')
    await button(w, 'Restart').trigger('click')
    await vi.advanceTimersByTimeAsync(3_000)
    expect(w.find('.clock').text()).toBe('00:00')
  })

  it('makes the notes larger and smaller, up to a limit', async () => {
    const { w } = await present()
    const size = () => Number((w.find('.words').element as HTMLElement).style.getPropertyValue('--notes'))
    const drawn = size()
    await button(w, 'Larger notes').trigger('click')
    expect(size()).toBeGreaterThan(drawn)
    await button(w, 'Smaller notes').trigger('click')
    await button(w, 'Smaller notes').trigger('click')
    expect(size()).toBeLessThan(drawn)
    expect(button(w, 'Smaller notes').attributes('disabled')).toBeDefined()
  })

  it('stays on a slide that is there when the deck gets shorter', async () => {
    const { w } = await present({ start: 2 })
    await w.setProps({ slides: slides.slice(0, 2), drawn: ['one', 'two'] })
    expect(count(w)).toBe('Slide 2 of 2')
  })

  it('ends with its button or Escape, at the slide it shows, and closes the audience window', async () => {
    const { w, opened } = await present({ start: 1 })
    await press('Escape', opened[0]!)
    expect(w.emitted('close')).toBeUndefined()
    await press('Escape')
    await button(w, 'End').trigger('click')
    expect(w.emitted('close')).toEqual([[1], [1]])
    w.unmount()
    wrapper = undefined
    expect(opened[0]!.close).toHaveBeenCalled()
  })

  it('closes the audience window when Folio itself is left', async () => {
    const { opened } = await present()
    window.dispatchEvent(new Event('pagehide'))
    expect(opened[0]!.close).toHaveBeenCalled()
  })

  it('has no second window on a phone, no word about one, and a clock without buttons', async () => {
    const { w, open } = await present({ phone: true })
    expect(open).not.toHaveBeenCalled()
    expect(w.find('.audience').exists()).toBe(false)
    expect(w.findAll('button').map(b => b.attributes('aria-label') ?? b.text())).toEqual(['Smaller notes', 'Larger notes', 'Previous slide', 'Next slide', 'Notes', 'Black screen', 'End'])
  })

  it('starts without a window on a computer, and opens and closes one when it is asked for', async () => {
    const { w, open, opened } = await present({ alone: true })
    expect(open).not.toHaveBeenCalled()
    expect(w.find('.audience').text()).toBe('Put the slides in a second window for the screen in the room.')
    await button(w, 'Second window').trigger('click')
    expect(open).toHaveBeenCalledTimes(1)
    expect(button(w, 'Second window').attributes('aria-pressed')).toBe('true')
    await button(w, 'Second window').trigger('click')
    expect(opened[0]!.close).toHaveBeenCalled()
    expect(w.find('.audience').text()).toBe('Put the slides in a second window for the screen in the room.')
  })

  it('keeps the one bar and the clock when the notes go and come back', async () => {
    const { w } = await present({ alone: true })
    await vi.advanceTimersByTimeAsync(4_000)
    expect(w.classes()).not.toContain('still')
    await press('s')
    expect(w.find('.presenter').exists()).toBe(false)
    expect(w.find('.count').text()).toBe('1 / 3')
    await vi.advanceTimersByTimeAsync(61_000)
    await press('s')
    expect(w.find('.clock').text()).toBe('01:05')
    expect(button(w, 'Notes').attributes('aria-pressed')).toBe('true')
    await w.trigger('click', { clientX: 900 })
    expect(count(w)).toBe('Slide 1 of 3')
  })

  it('makes the room black and keeps the notes here, and goes to a slide by its number from either window', async () => {
    const { w, opened } = await present()
    await press('b', opened[0]!)
    expect(shown(opened[0]!.document)).toBe('')
    expect(w.find('.black').exists()).toBe(false)
    expect(button(w, 'Black screen').attributes('aria-pressed')).toBe('true')
    expect(w.findAll('.words p').map(p => p.text())).toEqual(['Say hello.', 'Then wait.'])
    await press('3', opened[0]!)
    await press('Enter', opened[0]!)
    expect(shown(opened[0]!.document)).toBe('three')
    await press('b')
    expect(shown(opened[0]!.document)).toBe('')
    await w.trigger('click')
    expect(shown(opened[0]!.document)).toBe('three')
    expect(count(w)).toBe('Slide 3 of 3')
  })

  it('makes this screen black when there is no second window', async () => {
    const { w } = await present({ alone: true })
    await press('b')
    expect(w.find('.black').exists()).toBe(true)
    await w.trigger('click')
    expect(w.find('.black').exists()).toBe(false)
    expect(count(w)).toBe('Slide 1 of 3')
  })

  it('goes on when the full screen ends because the second window opens', async () => {
    const leave = vi.fn(() => Promise.resolve())
    Object.defineProperty(document, 'fullscreenElement', { value: document.body, configurable: true })
    Object.defineProperty(document, 'exitFullscreen', { value: leave, configurable: true })
    try {
      const { w } = await present()
      expect(leave).toHaveBeenCalled()
      Object.defineProperty(document, 'fullscreenElement', { value: null, configurable: true })
      document.dispatchEvent(new Event('fullscreenchange'))
      expect(w.emitted('close')).toBeUndefined()
    }
    finally {
      Reflect.deleteProperty(document, 'fullscreenElement')
      Reflect.deleteProperty(document, 'exitFullscreen')
    }
  })
})
