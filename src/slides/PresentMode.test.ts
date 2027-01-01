import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import PresentMode from './PresentMode.vue'
import { parseDeck } from './deck'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  vi.unstubAllGlobals()
})

/** A phone: a screen without hover. */
function onPhone() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(hover: none)', media: query }))
}

function present(start = 1) {
  wrapper = mount(PresentMode, {
    props: { css: '', drawn: ['<section>1</section>', '<section>2</section>', '<section>3</section>'], slides: parseDeck('# 1\n\n---\n\n# 2\n\n---\n\n# 3\n').slides, title: 'Deck', media: new Map(), start },
    attachTo: document.body,
    // The test DOM loads no frames; the slide inside one is tested in render.test.ts.
    global: { stubs: { SlideFrame: true } },
  })
  return wrapper
}

const where = (w: VueWrapper) => w.find('.count').text()

function touch(x: number, y = 100): Touch {
  return { clientX: x, clientY: y } as Touch
}

describe('Presenting', () => {
  it('goes on at every mouse click, wherever it lands', async () => {
    const w = present()
    Object.defineProperty(w.element, 'clientWidth', { value: 1440 })
    await w.trigger('click', { clientX: 40 })
    expect(where(w)).toContain('3 / 3')
    expect(w.find('.where').text()).toBe('Slide 3 of 3 · Esc to end')
  })

  it('on a phone, goes back on a tap on the left third and on elsewhere', async () => {
    onPhone()
    const w = present()
    Object.defineProperty(w.element, 'clientWidth', { value: 390 })
    await w.trigger('click', { clientX: 40 })
    expect(where(w)).toContain('1 / 3')
    await w.trigger('click', { clientX: 300 })
    await w.trigger('click', { clientX: 300 })
    expect(where(w)).toContain('3 / 3')
  })

  it('moves one slide on a sideways swipe, and not again on the click that follows it', async () => {
    const w = present()
    await w.trigger('touchstart', { touches: [touch(300)] })
    await w.trigger('touchend', { changedTouches: [touch(200)] })
    expect(where(w)).toContain('3 / 3')
    await w.trigger('click', { clientX: 200 })
    expect(where(w)).toContain('3 / 3')
    await w.trigger('touchstart', { touches: [touch(100)] })
    await w.trigger('touchend', { changedTouches: [touch(220)] })
    expect(where(w)).toContain('2 / 3')
  })

  it('ends from its own button, without a key, at the slide it shows', async () => {
    const w = present(0)
    await w.find('button[aria-label="Next slide"]').trigger('click')
    expect(where(w)).toContain('2 / 3')
    await w.find('button[aria-label="End"]').trigger('click')
    expect(w.emitted('close')).toEqual([[1]])
  })

  const key = async (w: VueWrapper, name: string) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: name }))
    await w.vm.$nextTick()
  }

  it('goes to a slide by its number and Enter', async () => {
    const w = present(0)
    await key(w, '3')
    await key(w, 'Enter')
    expect(where(w)).toBe('3 / 3')
    await key(w, 'ArrowLeft')
    await key(w, '9')
    await key(w, 'Enter')
    expect(where(w)).toBe('3 / 3')
  })

  it('makes the screen black, and the next press brings the same slide back', async () => {
    const w = present(1)
    await key(w, 'b')
    expect(w.find('.black').exists()).toBe(true)
    await w.trigger('click')
    expect(w.find('.black').exists()).toBe(false)
    expect(where(w)).toBe('2 / 3')
  })

  it('puts the bar away when nothing moves, and shows it again when something does', async () => {
    vi.useFakeTimers()
    const w = present()
    expect(w.classes()).not.toContain('still')
    await vi.advanceTimersByTimeAsync(3000)
    expect(w.classes()).toContain('still')
    await w.trigger('pointermove')
    expect(w.classes()).not.toContain('still')
    vi.useRealTimers()
  })
})
