import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'

/** A phone of 844 px high, whose keyboard takes the lower part of it. */
const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, width: 390, scale: 1 })
let wrapper: VueWrapper | undefined
let TypingBar: typeof import('./TypingBar.vue').default

beforeEach(async () => {
  vi.useFakeTimers()
  vi.stubGlobal('visualViewport', Object.assign(viewport, { height: 844, offsetTop: 0, scale: 1 }))
  vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(844)
  // The height of the keyboard is kept for the whole app: each test starts on a phone that showed none yet.
  vi.resetModules()
  TypingBar = (await import('./TypingBar.vue')).default
})
afterEach(() => {
  wrapper?.unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function keyboard(height: number, moved = 0) {
  Object.assign(viewport, { height: 844 - height, offsetTop: moved })
  viewport.dispatchEvent(new Event('resize'))
  await nextTick()
}
function bar(props = {}) {
  wrapper = mount(TypingBar, { props: { label: 'Formatting', ...props }, slots: { default: '<button>Bold</button><input>', panel: '<button>Large</button>' }, attachTo: document.body })
  return wrapper
}
const style = () => (wrapper!.element as HTMLElement).style

describe('the bar above the keyboard of a phone', () => {
  it('stands on the keyboard at once, without room for the home indicator, and at the foot of the screen without one', async () => {
    const w = bar()
    await nextTick()
    expect(style().top).toBe('844px')
    expect(w.classes()).not.toContain('on-keys')
    await keyboard(336)
    expect(style().top).toBe('508px')
    expect(w.classes()).toContain('on-keys')
  })

  it('knows the keyboard is there when iOS moved the page all the way down behind it', async () => {
    const w = bar()
    await keyboard(336, 336)
    expect(style().top).toBe('844px')
    expect(w.classes()).toContain('on-keys')
  })

  it('does not take the bars of a browser or a page that is zoomed in for a keyboard', async () => {
    const w = bar()
    await keyboard(80)
    expect(w.classes()).not.toContain('on-keys')
    Object.assign(viewport, { scale: 2 })
    await keyboard(422)
    expect(w.classes()).not.toContain('on-keys')
  })

  it('puts a panel in the place of the keyboard, as high as that was, and waits there until the keyboard is back', async () => {
    const w = bar()
    await keyboard(300)
    await w.setProps({ open: true })
    await keyboard(0)
    const panel = () => w.find('.typing-panel')
    expect(style().bottom).toBe('0px')
    expect((panel().element as HTMLElement).style.height).toBe('300px')
    expect(panel().text()).toBe('Large')

    await w.setProps({ open: false })
    expect(panel().exists()).toBe(true)
    expect(panel().text()).toBe('')
    await keyboard(300)
    await nextTick()
    expect(panel().exists()).toBe(false)
    expect(style().top).toBe('544px')
  })

  it('falls to the foot of the screen when no keyboard comes, such as with one that is connected', async () => {
    const w = bar()
    await keyboard(300)
    await w.setProps({ open: true })
    await keyboard(0)
    await w.setProps({ open: false })
    vi.advanceTimersByTime(700)
    await nextTick()
    expect(w.find('.typing-panel').exists()).toBe(false)
  })

  it('does not wait on a device that showed no keyboard yet', async () => {
    const w = bar({ open: true })
    await w.setProps({ open: false })
    expect(w.find('.typing-panel').exists()).toBe(false)
  })

  it('tells how much of the page it covers, and no longer when it goes', async () => {
    const w = bar()
    vi.spyOn(w.find('.typing-pill').element, 'getBoundingClientRect').mockReturnValue(new DOMRect(8, 448, 374, 52))
    await keyboard(336)
    await nextTick()
    expect(w.emitted('placed')!.at(-1)).toEqual([448])
    expect(document.documentElement.style.getPropertyValue('--typing')).toBe('396px')
    w.unmount()
    wrapper = undefined
    expect(document.documentElement.style.getPropertyValue('--typing')).toBe('')
  })

  it('keeps the caret in the page when a key is pressed, and lets a field in it take it', () => {
    const w = bar()
    const press = (on: string) => {
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      w.find(on).element.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(press('button')).toBe(true)
    expect(press('input')).toBe(false)
  })
})
