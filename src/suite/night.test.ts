import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let change: ((event: { matches: boolean }) => void) | undefined

async function open(dark: boolean, look?: string) {
  vi.resetModules()
  if (look !== undefined) window.localStorage.setItem('folio.look', look)
  vi.stubGlobal('matchMedia', () => ({ matches: dark, addEventListener: (_: string, heard: typeof change) => { change = heard } }))
  return import('./night')
}

const kept = () => window.localStorage.getItem('folio.look')

beforeEach(() => window.localStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  document.documentElement.classList.remove('night')
})

describe('light or dark', () => {
  it('follows the device until the person chooses', async () => {
    const { night } = await open(false)
    expect(night.value).toBe(false)
    change?.({ matches: true })
    expect(night.value).toBe(true)
  })

  it('keeps a choice on this device, whatever the device does', async () => {
    const { night, turn } = await open(false)
    turn()
    expect([night.value, kept()]).toEqual([true, 'dark'])
    change?.({ matches: true })
    change?.({ matches: false })
    expect(night.value).toBe(true)
    expect((await open(false)).night.value).toBe(true)
  })

  it('follows the device again once the person turns back to what it does', async () => {
    const { night, turn } = await open(true, 'light')
    expect(night.value).toBe(false)
    turn()
    expect([night.value, kept()]).toEqual([true, null])
    change?.({ matches: false })
    expect(night.value).toBe(false)
  })

  it('hears a choice made in another tab, and passes over a value it does not know', async () => {
    const { night } = await open(false, 'purple')
    expect(night.value).toBe(false)
    window.localStorage.setItem('folio.look', 'dark')
    window.dispatchEvent(new StorageEvent('storage', { key: 'folio.look' }))
    expect(night.value).toBe(true)
  })

  it('colours the page and the bar of the browser', async () => {
    const { show } = await open(false)
    document.head.innerHTML = '<meta name="theme-color" content="#ffffff">'
    const bar = () => document.querySelector('meta')?.getAttribute('content')
    show(true, '#ffffff')
    expect([document.documentElement.classList.contains('night'), bar()]).toEqual([true, '#1a1917'])
    show(false, '#ffffff')
    expect([document.documentElement.classList.contains('night'), bar()]).toEqual([false, '#ffffff'])
  })
})
