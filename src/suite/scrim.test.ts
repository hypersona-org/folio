import { describe, expect, it, vi } from 'vitest'
import { backdrop } from './scrim'

function press(scrim: ReturnType<typeof backdrop>, back: HTMLElement, down: EventTarget, up: EventTarget) {
  scrim.onPointerdown({ target: down, currentTarget: back } as unknown as PointerEvent)
  scrim.onClick({ target: up, currentTarget: back } as unknown as MouseEvent)
}

describe('The backdrop of a dialog', () => {
  const back = document.createElement('div')
  const tab = document.createElement('button')

  it('closes the dialog on a press that starts and ends on it', () => {
    const close = vi.fn()
    press(backdrop(close), back, back, back)
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('keeps the dialog open when a tap on a tab lands on the backdrop because the dialog shrank under the finger', () => {
    const close = vi.fn()
    press(backdrop(close), back, tab, back)
    expect(close).not.toHaveBeenCalled()
  })

  it('keeps the dialog open on a press inside it', () => {
    const close = vi.fn()
    press(backdrop(close), back, tab, tab)
    expect(close).not.toHaveBeenCalled()
  })

  it('needs a new press on the backdrop after each click', () => {
    const close = vi.fn()
    const scrim = backdrop(close)
    press(scrim, back, back, back)
    scrim.onClick({ target: back, currentTarget: back } as unknown as MouseEvent)
    expect(close).toHaveBeenCalledTimes(1)
  })
})
