import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import SlideThumb from './SlideThumb.vue'

const props = { css: '', slide: '<svg></svg>', media: new Map(), title: 'What it costs' }

afterEach(() => vi.unstubAllGlobals())

describe('a slide of the rail', () => {
  it('shows its title until it is near the part that shows, then draws the slide and stops looking', async () => {
    let tell: (entries: { isIntersecting: boolean }[]) => void = () => undefined
    let looking = 0
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: typeof tell) { tell = callback }
      observe() { looking++ }
      disconnect() { looking = 0 }
    })
    const thumb = mount(SlideThumb, { props, global: { stubs: { SlideFrame: true } } })
    await thumb.vm.$nextTick()
    expect(looking).toBeGreaterThan(0)
    expect(thumb.text()).toBe('What it costs')
    tell([{ isIntersecting: false }])
    await thumb.vm.$nextTick()
    expect(thumb.find('slide-frame-stub').exists()).toBe(false)
    tell([{ isIntersecting: true }])
    await thumb.vm.$nextTick()
    expect(thumb.find('slide-frame-stub').exists()).toBe(true)
    expect(looking).toBe(0)
  })
})
