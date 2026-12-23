import { styleFrame } from './render'

/**
 * The window for the big screen, beside the presenter view: the slide and nothing else, never a note.
 *
 * It is an empty window this page opens and fills, so it has no address, no token and no script of its own, and it takes
 * over this page's content security policy. The slide in it is the same sandboxed frame as everywhere else
 * (SlideFrame.vue), which the presenter view draws into `room`.
 */
export interface Audience {
  window: Window
  /** Where the slide goes. */
  room: HTMLElement
  /** Takes the line that tells how to place the window off the slide. */
  settle: () => void
  /** True once the person closed the window, or it shows something else (reloaded, another address). */
  gone: () => boolean
  close: () => void
}

const HINT = 'Move this window to the big screen, then click it to fill that screen'

const CSS = `html,body{height:100%}
body{display:flex;align-items:center;justify-content:center;background:#000;cursor:default}
.room{width:min(100vw,calc(100vh * 16 / 9))}
.room iframe{display:block;width:100%;aspect-ratio:16/9;border:0;pointer-events:none}
.hint{position:fixed;bottom:32px;left:50%;box-sizing:border-box;max-width:calc(100vw - 32px);width:max-content;margin:0;padding:14px 22px;border-radius:14px;transform:translateX(-50%);background:#191918;color:#f3f2ef;font:500 15px/22px 'Inter Variable',system-ui,sans-serif;text-align:center}`

/** Opens the window. Call it from a click: a browser blocks it otherwise. Undefined when the browser blocked it. */
export function openAudience(title: string): Audience | undefined {
  // The name makes a second call take over a window an earlier page left open.
  const opened = window.open('', 'folio-audience', 'popup,width=1280,height=720')
  if (opened === null) return undefined
  const doc = opened.document
  doc.title = title
  doc.documentElement.lang = 'en'
  styleFrame(doc, CSS)

  const room = doc.createElement('div')
  room.className = 'room'
  const hint = doc.createElement('p')
  hint.className = 'hint'
  hint.textContent = HINT
  doc.body.replaceChildren(room, hint)

  const settle = () => hint.remove()
  doc.documentElement.onclick = () => {
    settle()
    if (doc.fullscreenElement === null) doc.documentElement.requestFullscreen?.().catch(() => undefined)
  }

  return {
    window: opened,
    room,
    settle,
    gone: () => opened.closed || !shows(opened, doc),
    close: () => opened.close(),
  }
}

function shows(opened: Window, doc: Document): boolean {
  try {
    return opened.document === doc
  }
  catch {
    // The person went to another site in it, which this page may not look at.
    return false
  }
}
