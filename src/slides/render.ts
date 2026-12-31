import { Marp } from '@marp-team/marp-core'
import interCss from '@fontsource-variable/inter/index.css?inline'
import bricolageCss from '@fontsource-variable/bricolage-grotesque/index.css?inline'
import { THEMES } from './theme'
import { plainText } from './deck'

/**
 * Renders a deck with Marp Core and puts one slide into a sandboxed frame.
 *
 * Three layers keep a deck from running anything. Marp renders with `html: false`, so HTML in the Markdown is shown as
 * text. The output is then rebuilt element by element from an allow list, so no script, frame, object or event handler
 * attribute survives, and links lose their address. And the frame it lands in is sandboxed without `allow-scripts`, so
 * even markup that got through could not run. The page's content security policy still applies inside the frame, so
 * styles are set through the CSS object model, never as inline `style` attributes or `<style>` elements.
 */

export interface Rendered {
  /** The CSS of the deck's theme, Marp's own rules included. */
  css: string
  /** One `<svg>` per slide, as Marp wrote it. */
  slides: string[]
}

/** What the frame shows for a file the deck links to. */
export interface ShownMedia {
  kind: 'image' | 'video' | 'file'
  /** A `data:` or `blob:` address of the bytes, fetched with the app's token. Absent while loading. */
  url?: string
  name: string
}

/** A change Claude suggested, as the preview marks it: the text it adds and the text it takes out. */
export interface TrackedMark {
  /** Text the suggestion adds, as the reader sees it (Markdown syntax taken out). */
  inserted: string
  /** Text the suggestion removes, as the reader sees it. */
  removed: string
}

let marp: Marp | undefined

function engine(): Marp {
  if (marp === undefined) {
    marp = new Marp({
      html: false,
      script: false,
      math: false,
      minifyCSS: false,
      emoji: { shortcode: false, unicode: false },
      inlineSVG: true,
    })
    for (const css of THEMES) marp.themeSet.add(css)
    sayLines(marp)
    marp.themeSet.default = marp.themeSet.get('folio')
  }
  return marp
}

interface Block {
  type: string
  map: [number, number] | null
  hidden: boolean
  attrSet: (name: string, value: string) => void
}

/**
 * Notes on each heading, paragraph and point which lines of the deck its words are on, so a person can type on the slide
 * (`words.ts`). A point whose words are not a paragraph of their own carries them itself.
 */
function sayLines(engine: Marp) {
  const { core } = engine.markdown as unknown as { core: { ruler: { push: (name: string, rule: (state: { tokens: Block[] }) => void) => void } } }
  core.ruler.push('folio_lines', ({ tokens }) => {
    tokens.forEach((token, i) => {
      const own = token.type === 'heading_open' || (token.type === 'paragraph_open' && !token.hidden)
      const first = token.type === 'list_item_open' ? tokens[i + 1] : undefined
      const lines = own
        ? token.map
        : first?.type === 'paragraph_open' && first.hidden
          ? first.map
          : first?.type === 'list_item_close' && token.map ? [token.map[0], token.map[0] + 1] : null
      if (lines !== null) token.attrSet('data-lines', lines.join('-'))
    })
  })
}

export function renderDeck(markdown: string): Rendered {
  const { html, css } = engine().render(markdown)
  const doc = new DOMParser().parseFromString(withoutStyleAttributes(html), 'text/html')
  const slides = [...doc.querySelectorAll('div.marpit > svg')].map(svg => svg.outerHTML)
  return { css: withoutFetches(css), slides }
}

/**
 * Takes out of the deck's CSS everything that would fetch: `@import` rules and `url()` values other than `data:`. Marp
 * lets a deck add CSS (a `<style>` element, kept whatever the HTML setting, or the `style` directive), and a request to an address the deck chose would tell that address the deck
 * was opened. The page's policy would refuse the request too; this keeps it from being made at all.
 */
export function withoutFetches(css: string): string {
  // A CSS escape can spell `url(` the steps before do not see (`\75 rl(`), and `image-set()` takes a bare string
  // address. The last step drops any declaration that has either.
  return withoutEscapedFetches(withoutUrls(css.replace(/@import\b[^;]*;?/gi, '')))
}

const URL_OPEN = /url\(/gi
const DATA = /^data:/i
const IMAGE_SET = /image-set\(/i

/** Each `url(…)` up to its first `)` becomes `none`, unless `data:` follows `url(` at once. */
function withoutUrls(css: string): string {
  let out = ''
  let done = 0
  URL_OPEN.lastIndex = 0
  for (let match = URL_OPEN.exec(css); match !== null; match = URL_OPEN.exec(css)) {
    const inside = match.index + match[0].length
    if (DATA.test(css.slice(inside, inside + 5))) continue
    const close = css.indexOf(')', inside)
    // With no ) left, no later url( closes either.
    if (close === -1) break
    out += css.slice(done, match.index) + 'none'
    done = close + 1
    URL_OPEN.lastIndex = done
  }
  return out + css.slice(done)
}

/** Drops each part between `;`, `{` and `}` that has a `\` or `image-set(`, with the `;` after it. */
function withoutEscapedFetches(css: string): string {
  let out = ''
  let start = 0
  while (start <= css.length) {
    let end = start
    while (end < css.length && css[end] !== ';' && css[end] !== '{' && css[end] !== '}') end++
    const part = css.slice(start, end)
    const dropped = part.includes('\\') || IMAGE_SET.test(part)
    if (!dropped) out += part
    if (end === css.length) break
    if (!dropped || css[end] !== ';') out += css[end]
    start = end + 1
  }
  return out
}

/** Where a `style` attribute waits until it is set through the object model. */
const STYLE = 'data-folio-style'

/**
 * Renames `style` attributes before the markup is parsed. A parsed document inherits the page's policy, which refuses
 * inline styles and reports each one, so Marp's own layout styles travel under another name and are applied through
 * the CSS object model when the slide is built. Marp escapes quotes in text and attribute values, so the pattern
 * only meets real attributes.
 */
function withoutStyleAttributes(html: string): string {
  return html.replace(/(\s)style="/g, `$1${STYLE}="`)
}

/** Elements that may appear in a slide. Everything else is dropped with its children. */
const ELEMENTS = new Set([
  'svg', 'foreignobject', 'section', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'ul', 'ol', 'li', 'a', 'img', 'strong',
  'em', 'b', 'i', 'u', 's', 'del', 'ins', 'mark', 'code', 'pre', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th',
  'td', 'footer', 'header', 'span', 'br', 'hr', 'sup', 'sub', 'div', 'figure', 'figcaption',
])

/** Attributes that may stay. `style` is moved to the CSS object model, `src` only ever takes a fetched address. */
const ATTRIBUTES = new Set(['id', 'class', 'alt', 'viewbox', 'width', 'height', 'colspan', 'rowspan', 'start', 'lang'])

const SAFE_URL = /^(?:data:image\/(?:png|jpeg|webp|gif);base64,|blob:)/

/**
 * Builds one slide in `target` (the frame's body). `media` maps the addresses the deck links to onto what was fetched.
 * Returns nothing; the frame is rebuilt from scratch on every call.
 */
export function mountSlide(target: HTMLElement, svgHtml: string, media: ReadonlyMap<string, ShownMedia>, marks: readonly TrackedMark[] = []): void {
  const doc = target.ownerDocument
  const parsed = new DOMParser().parseFromString(`<body>${withoutStyleAttributes(svgHtml)}</body>`, 'text/html')
  const built = [...parsed.body.childNodes].map(node => rebuild(doc, node, media)).filter((node): node is Node => node !== null)
  // Marp's CSS selects slides under `div.marpit`.
  const wrapper = doc.createElement('div')
  wrapper.className = 'marpit'
  wrapper.append(...built)
  target.replaceChildren(wrapper)
  marks.forEach(mark => markChange(target, mark))
}

function rebuild(doc: Document, node: Node, media: ReadonlyMap<string, ShownMedia>): Node | null {
  if (node.nodeType === 3) return doc.createTextNode(node.textContent ?? '')
  if (node.nodeType !== 1) return null
  const source = node as Element
  const name = source.localName.toLowerCase()
  if (!ELEMENTS.has(name)) return null
  if (name === 'img') return image(doc, source, media)
  if (name === 'a') return link(doc, source, media)
  const inSvg = name === 'svg' || name === 'foreignobject'
  const element = inSvg ? doc.createElementNS('http://www.w3.org/2000/svg', name === 'svg' ? 'svg' : 'foreignObject') : doc.createElement(name)
  copyAttributes(source, element)
  source.childNodes.forEach((child) => {
    const rebuilt = rebuild(doc, child, media)
    if (rebuilt !== null) element.appendChild(rebuilt)
  })
  return element
}

function copyAttributes(source: Element, element: Element): void {
  for (const attribute of [...source.attributes]) {
    const name = attribute.name.toLowerCase()
    if (ATTRIBUTES.has(name) || (name.startsWith('data-') && !name.startsWith('data-on') && name !== STYLE)) {
      element.setAttribute(attribute.name, attribute.value)
    }
  }
  const style = source.getAttribute(STYLE)
  if (style !== null && 'style' in element) {
    // Through the object model, which the page's policy allows, and without any url(): a background picture is not
    // fetched with the app's token, so it would only ever be a request to an address the deck chose.
    (element as HTMLElement).style.cssText = inlineStyle(style)
  }
}

/** A slide's own `style` attribute, without any address: no `url()`, no escapes, no `image-set()`. */
function inlineStyle(style: string): string {
  return withoutFetches(style.replace(/url\([^)]*\)/gi, 'none'))
}

function image(doc: Document, source: Element, media: ReadonlyMap<string, ShownMedia>): Node {
  const address = source.getAttribute('src') ?? ''
  const shown = media.get(address)
  const alt = source.getAttribute('alt') ?? ''
  if (shown?.kind === 'video' || /^video\b/i.test(alt)) {
    const video = doc.createElement('video')
    video.controls = true
    video.preload = 'metadata'
    if (shown?.url !== undefined && SAFE_URL.test(shown.url)) video.src = shown.url
    video.setAttribute('aria-label', alt.replace(/^video\s*/i, '') || shown?.name || 'Video')
    return video
  }
  const img = doc.createElement('img')
  img.alt = alt
  const style = source.getAttribute(STYLE)
  if (style !== null) img.style.cssText = inlineStyle(style)
  if (shown?.url !== undefined && SAFE_URL.test(shown.url)) img.src = shown.url
  else img.classList.add('folio-missing')
  if (shown !== undefined) img.dataset.name = shown.name
  return img
}

function link(doc: Document, source: Element, media: ReadonlyMap<string, ShownMedia>): Node {
  const shown = media.get(source.getAttribute('href') ?? '')
  // No address survives: the frame cannot navigate, and the person opens files from the deck's attachments.
  const span = doc.createElement('span')
  span.className = shown?.kind === 'file' ? 'folio-file' : 'folio-link'
  span.textContent = source.textContent ?? ''
  return span
}

/** Marks a suggested change: the inserted text underlined in the agent colour, the removed text struck through. */
function markChange(root: HTMLElement, mark: TrackedMark): void {
  const doc = root.ownerDocument
  const inserted = mark.inserted.trim()
  const removed = mark.removed.trim()
  if (inserted !== '') {
    const found = findText(root, inserted)
    if (found === undefined) return
    const { node, at } = found
    const range = doc.createRange()
    range.setStart(node, at)
    range.setEnd(node, at + inserted.length)
    const ins = doc.createElement('ins')
    ins.className = 'folio-tracked'
    range.surroundContents(ins)
    if (removed !== '') {
      const del = doc.createElement('del')
      del.className = 'folio-tracked'
      del.textContent = removed
      ins.before(del, doc.createTextNode(' '))
    }
    blockOf(ins)?.classList.add('folio-changed')
  }
  else if (removed !== '') {
    const found = findText(root, removed)
    if (found === undefined) return
    const range = doc.createRange()
    range.setStart(found.node, found.at)
    range.setEnd(found.node, found.at + removed.length)
    const del = doc.createElement('del')
    del.className = 'folio-tracked'
    range.surroundContents(del)
    blockOf(del)?.classList.add('folio-changed')
  }
}

function findText(root: Node, text: string): { node: Text, at: number } | undefined {
  const walker = root.ownerDocument!.createTreeWalker(root, 4)
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const at = (node.textContent ?? '').indexOf(text)
    if (at !== -1) return { node: node as Text, at }
  }
  return undefined
}

function blockOf(node: Element): Element | null {
  return node.closest('li, p, h1, h2, h3, h4, h5, h6, blockquote')
}

/** The reader's text of a piece of Markdown, line by line, for matching a suggestion against the rendered slide. */
export function readerText(markdown: string): string {
  return markdown.split('\n').map(plainText).filter(line => line !== '').join(' ')
}

/** The fonts and the frame's own layout, added to the theme's CSS inside the frame. */
export const FRAME_CSS = `${interCss}\n${bricolageCss}\nhtml,body{margin:0;padding:0;background:transparent;overflow:hidden}
svg[data-marpit-svg]{display:block;width:100%;height:auto}
img.folio-missing{background:#e9e8e4}`

/**
 * Sets a frame's styles through constructable style sheets, which the page's policy allows. Falls back to nothing in a
 * document that has none (the test DOM), where styles do not matter.
 */
export function styleFrame(doc: Document, css: string): void {
  const view = doc.defaultView as (Window & typeof globalThis) | null
  if (view === null || typeof view.CSSStyleSheet !== 'function' || !('adoptedStyleSheets' in doc)) return
  const sheet = new view.CSSStyleSheet()
  sheet.replaceSync(`${FRAME_CSS}\n${css}`)
  doc.adoptedStyleSheets = [sheet]
}
