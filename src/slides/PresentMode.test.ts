import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import PresentMode from './PresentMode.vue'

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
    props: { css: '', slides: ['<section>1</section>', '<section>2</section>', '<section>3</section>'], media: new Map(), start },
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
    await w.findAll('button').find(b => b.text() === 'End')!.trigger('click')
    expect(w.emitted('close')).toEqual([[1]])
  })
})
