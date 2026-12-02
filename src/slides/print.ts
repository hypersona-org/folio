import type { ShownMedia } from './render'
import { mountSlide, styleFrame } from './render'

/**
 * Prints the deck, one slide per page, so the browser's print dialog can save it as PDF. The slides are built in a
 * frame of their own that may run no script; `allow-modals` only lets this page open the print dialog for it.
 */
export function printDeck(css: string, slides: readonly string[], media: ReadonlyMap<string, ShownMedia>, title: string): void {
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals')
  frame.setAttribute('aria-hidden', 'true')
  frame.title = title
  frame.className = 'folio-print-frame'
  document.body.appendChild(frame)
  const doc = frame.contentDocument
  if (doc === null) {
    frame.remove()
    return
  }
  doc.title = title
  styleFrame(doc, `${css}\n@page{size:1280px 720px;margin:0}html,body{overflow:visible}svg[data-marpit-svg]{width:1280px;height:720px;break-after:page}`)
  const pages = doc.createElement('div')
  pages.className = 'marpit'
  slides.forEach((slide) => {
    const page = doc.createElement('div')
    mountSlide(page, slide, media)
    pages.append(...(page.firstElementChild?.childNodes ?? []))
  })
  doc.body.replaceChildren(pages)
  const view = frame.contentWindow
  const done = () => setTimeout(() => frame.remove(), 1000)
  view?.addEventListener('afterprint', done, { once: true })
  // Fonts and pictures are already in memory, so a short wait lets them lay out before the dialog takes the page.
  setTimeout(() => {
    try {
      view?.focus()
      view?.print()
    }
    finally {
      if (view === null) done()
    }
  }, 300)
}
