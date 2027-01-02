import type { InitializeConfig, Mermaid } from 'mermaid'

/**
 * Makes a drawing of Mermaid code (round v342). The library is large, so it is fetched when a page holds its first
 * drawing. The code may be someone else's: what the library answers is taken apart and only shapes and words go on the
 * page (`plainTree`).
 */

/** A drawing and the size it was made for. It stands in a shadow root with `STYLES`. */
export interface Drawing {
  svg: SVGSVGElement
  width: number
  height: number
}

/** No drawing can be made of the code: the line where reading stopped, or that there is more than fits in one drawing. */
export class NotFinished extends Error {
  readonly line: number | undefined
  readonly tooMuch: boolean
  constructor(line: number | undefined, tooMuch = false) {
    super('not finished')
    this.line = line
    this.tooMuch = tooMuch
  }
}

/**
 * The look of a flow in round v342. The colours are variables that docs.css gives the place of the drawing, so they
 * follow the night, and a page on paper is by day.
 */
const CONFIG: InitializeConfig = {
  startOnLoad: false,
  securityLevel: 'stricter',
  // What the code itself may not set: how safe the library is, and the look, which is Folio's.
  secure: ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'maxEdges', 'theme', 'themeVariables', 'themeCSS', 'fontFamily', 'altFontFamily'],
  theme: 'base',
  fontFamily: '\'Inter Variable\', Inter, sans-serif',
  themeVariables: { primaryColor: '#eeecfd', primaryBorderColor: '#8f86ee', primaryTextColor: '#2f2d28', lineColor: '#8b877e', background: '#ffffff', fontSize: '15px' },
  flowchart: { curve: 'basis', minNodeWidth: 0, padding: 16, nodeSpacing: 38, rankSpacing: 46 },
}

/** The styles of a drawing in its shadow root, where no class of the page reaches it. */
export const STYLES = `
svg { display: block; width: 100%; height: auto; }
.mermaid-flowchart .node rect:not([rx]) { rx: 10px; }
.mermaid-flowchart .node :is(rect, polygon, path, circle) { stroke-width: 1.5px; }
.mermaid-flowchart .node text { font-weight: 550; }
.mermaid-flowchart .edgeLabel rect { stroke: none; }
`

const SVG = 'http://www.w3.org/2000/svg'
const SHAPES = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'textPath', 'defs', 'marker', 'title', 'desc', 'symbol', 'use', 'clipPath', 'mask', 'pattern', 'linearGradient', 'radialGradient', 'stop'])
/** An address that leads out of the drawing, in each way a style can write one. Inside it `url(#…)` names a marker or a colour. */
const OUTSIDE = /url\(\s*(?!["']?#)|(?:image|image-set|src)\(|\\/i

/** Only shapes and words: no script, no style sheet, no picture, no link and no address outside the drawing. */
export function plainTree(root: Element): void {
  for (const element of [...root.querySelectorAll('*')]) {
    if (element.localName === 'a') element.replaceWith(...element.childNodes)
    else if (element.namespaceURI !== SVG || !SHAPES.has(element.localName)) element.remove()
  }
  for (const element of [root, ...root.querySelectorAll('*')]) {
    for (const { name, value, localName } of [...element.attributes]) {
      const leads = localName === 'href' ? !value.startsWith('#') : OUTSIDE.test(value)
      if (leads || /^on/i.test(localName) || localName === 'src') element.removeAttribute(name)
    }
  }
}

/** What the page's policy takes from the markup, a `style` of its own on a shape, put back in the way it allows. */
function restyle(root: Element): void {
  for (const element of [root, ...root.querySelectorAll('[style]')]) {
    const style = element.getAttribute('style')
    if (style === null) continue
    element.removeAttribute('style')
    ;(element as SVGElement).style.cssText = style
  }
}

let library: Promise<Mermaid> | undefined
/** Told when the library is there: one drawing may have asked for it again after others had given up. */
export const arrived = new Set<() => void>()
function fetched(): Promise<Mermaid> {
  library ??= import('mermaid').then(({ createMermaid }) => {
    const mermaid = createMermaid()
    mermaid.initialize(CONFIG)
    queueMicrotask(() => { for (const tell of [...arrived]) tell() })
    return mermaid
  })
  // Without a network it is asked again the next time.
  library.catch(() => { library = undefined })
  return library
}

let made = 0
const kept = new Map<string, Drawing | NotFinished>()
const named = (code: string, room: number) => `${room} ${code}`
const copyOf = (drawing: Drawing): Drawing => ({ ...drawing, svg: drawing.svg.cloneNode(true) as SVGSVGElement })

/** What was made of this code before, without waiting. */
export function drawn(code: string, room: number): Drawing | NotFinished | undefined {
  const found = kept.get(named(code, room))
  return found === undefined || found instanceof NotFinished ? found : copyOf(found)
}

/**
 * Makes the drawing for a place `room` pixels wide: where a flow from left to right does not fit, it goes from top to
 * bottom. Fails with `NotFinished` when the code cannot be read, and with another error without a network.
 */
export async function draw(code: string, room: number): Promise<Drawing> {
  const before = drawn(code, room)
  if (before instanceof NotFinished) throw before
  if (before !== undefined) return before
  const mermaid = await fetched()
  let result: Drawing | NotFinished
  try {
    const { svg, width, height } = await mermaid.render(`drawing-${++made}`, code, { availableWidth: room })
    result = { svg: taken(svg), width, height }
  }
  catch (error) {
    const { code: why, line } = error as { code?: string, line?: number }
    // A part of the library that did not arrive, or a fault of its own, says nothing about the code.
    if (why === undefined || why === 'NOT_LOADED' || why === 'INTERNAL') throw error
    const tooMuch = why === 'LIMIT'
    result = new NotFinished(!tooMuch && line !== undefined && line > 0 ? line : undefined, tooMuch)
  }
  if (kept.size >= 200) kept.delete(kept.keys().next().value!)
  kept.set(named(code, room), result)
  if (result instanceof NotFinished) throw result
  return copyOf(result)
}

function taken(text: string): SVGSVGElement {
  const read = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement
  plainTree(read)
  const svg = document.importNode(read, true) as unknown as SVGSVGElement
  restyle(svg)
  svg.style.maxWidth = ''
  return svg
}
