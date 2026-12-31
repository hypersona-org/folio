import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import PresenterView from './PresenterView.vue'
import { openAudience } from './audience'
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

function present(props: { start?: number, alone?: boolean, secondWindow?: boolean, blocked?: boolean } = {}) {
  const windows = opensWindows(props.blocked)
  wrapper = mount(PresenterView, {
    props: {
      css: '', drawn: ['one', 'two', 'three'], slides, title: 'Deck', media: new Map(), start: props.start ?? 0,
      audience: props.alone ? undefined : openAudience('Deck'), alone: props.alone ?? false, secondWindow: props.secondWindow ?? false,
    },
    attachTo: document.body,
    // The test DOM loads no frames: the stub shows which slide it was given.
    global: { stubs: { SlideFrame: { props: ['slide', 'label'], template: '<i class="frame">{{ slide }}</i>' } } },
  })
  return { w: wrapper, ...windows }
}

const count = (w: VueWrapper) => w.find('.moves p').text()
const shown = (doc: Document) => doc.querySelector('.room')?.textContent
const button = (w: VueWrapper, name: string) => w.findAll('button').find(b => b.text() === name || b.attributes('aria-label') === name)!

async function press(key: string, target: EventTarget = window, init: KeyboardEventInit = {}) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
  await nextTick()
}

describe('the presenter view', () => {
  it('shows this slide, the next one and the notes, and shows the audience the slide alone', async () => {
    const { w, opened } = present()
    await nextTick()
    expect(w.find('.now').text()).toBe('one')
    expect(w.find('.next-slide').text()).toBe('two')
    expect(w.findAll('.words p').map(p => p.text())).toEqual(['Say hello.', 'Then wait.'])
    expect(shown(opened[0]!.document)).toBe('one')
    expect(opened[0]!.document.body.textContent).not.toContain('Say hello')
  })

  it('moves the audience along with its buttons and keys, and with keys pressed in the audience window', async () => {
    const { w, opened } = present()
    const doc = opened[0]!.document
    await button(w, 'Next slide').trigger('click')
    expect(shown(doc)).toBe('two')
    expect(doc.querySelector('.hint')).toBeNull()
    expect(w.find('.none').text()).toBe('No notes on this slide')
    await press('ArrowRight')
    expect(shown(doc)).toBe('three')
    expect(w.find('.over').text()).toBe('End of the deck')
    expect(button(w, 'Next slide').attributes('disabled')).toBeDefined()
    await press('PageUp', opened[0]!)
    expect(count(w)).toBe('Slide 2 of 3')
    await button(w, 'Previous slide').trigger('click')
    expect(shown(doc)).toBe('one')
  })

  it('leaves the shortcuts of the browser alone, and space on a button to that button', async () => {
    const { w } = present()
    await press('ArrowRight', window, { altKey: true })
    await press(' ', button(w, 'Pause').element)
    expect(count(w)).toBe('Slide 1 of 3')
    await press(' ')
    expect(count(w)).toBe('Slide 2 of 3')
  })

  it('says when the audience window was closed, and opens it again at this slide', async () => {
    const { w, opened } = present({ start: 1 })
    expect(w.find('.audience').text()).toBe('Audience window open')
    opened[0]!.closed = true
    await vi.advanceTimersByTimeAsync(600)
    expect(w.find('.audience').text()).toContain('The audience window is closed')
    await button(w, 'Open it again').trigger('click')
    expect(w.find('.audience').text()).toBe('Audience window open')
    expect(shown(opened[1]!.document)).toBe('two')
    await press('ArrowRight', opened[1]!)
    expect(count(w)).toBe('Slide 3 of 3')
  })

  it('works without the audience window when the browser blocks it', () => {
    const { w } = present({ blocked: true })
    expect(w.find('.audience').text()).toContain('The audience window is closed')
    expect(w.find('.now').text()).toBe('one')
  })

  it('times the talk, pauses, goes on and starts again', async () => {
    const { w } = present()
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
    const { w } = present()
    await vi.advanceTimersByTimeAsync(3_000)
    await button(w, 'Pause').trigger('click')
    await button(w, 'Restart').trigger('click')
    await vi.advanceTimersByTimeAsync(3_000)
    expect(w.find('.clock').text()).toBe('00:00')
  })

  it('makes the notes larger and smaller, up to a limit', async () => {
    const { w } = present()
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
    const { w } = present({ start: 2 })
    await w.setProps({ slides: slides.slice(0, 2), drawn: ['one', 'two'] })
    expect(count(w)).toBe('Slide 2 of 2')
  })

  it('ends with its button or Escape, at the slide it shows, and closes the audience window', async () => {
    const { w, opened } = present({ start: 1 })
    await press('Escape', opened[0]!)
    expect(w.emitted('close')).toBeUndefined()
    await press('Escape')
    await button(w, 'End').trigger('click')
    expect(w.emitted('close')).toEqual([[1], [1]])
    w.unmount()
    wrapper = undefined
    expect(opened[0]!.close).toHaveBeenCalled()
  })

  it('closes the audience window when Folio itself is left', () => {
    const { opened } = present()
    window.dispatchEvent(new Event('pagehide'))
    expect(opened[0]!.close).toHaveBeenCalled()
  })

  it('is alone on a phone: no window, no word about one, and a timer without buttons', () => {
    const { w, open } = present({ alone: true })
    expect(open).not.toHaveBeenCalled()
    expect(w.find('.audience').exists()).toBe(false)
    expect(w.findAll('button').map(b => b.text() || b.attributes('aria-label'))).toEqual(['Slides', 'End', 'A', 'A', 'Previous slide', 'Next slide'])
  })

  it('starts without a window on a computer, and opens one when it is asked for', async () => {
    const { w, open } = present({ alone: true, secondWindow: true })
    expect(open).not.toHaveBeenCalled()
    await w.findAll('button').find(b => b.text() === 'Second window')!.trigger('click')
    expect(open).toHaveBeenCalledTimes(1)
    expect(w.find('.audience').text()).toBe('Audience window open')
    expect(w.findAll('button').map(b => b.text())).not.toContain('Slides')
  })
})
