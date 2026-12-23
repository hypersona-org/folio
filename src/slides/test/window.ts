import { vi } from 'vitest'

/** Stands in for the window a browser opens, which the test DOM does not have: a document, listeners, and `closed`. */
export class FakeWindow extends EventTarget {
  document = document.implementation.createHTMLDocument('')
  closed = false
  close = vi.fn(() => { this.closed = true })
}

/** Makes `window.open` answer with new fake windows, or with nothing, as a browser that blocks them does. */
export function opensWindows(blocked = false) {
  const opened: FakeWindow[] = []
  const open = vi.fn(() => {
    if (blocked) return null
    const next = new FakeWindow()
    opened.push(next)
    return next as unknown as Window
  })
  vi.spyOn(window, 'open').mockImplementation(open)
  return { open, opened }
}
