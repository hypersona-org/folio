/** The run of `char` at the end of `text`: `trailing('a\n\n', '\n')` is `'\n\n'`. */
export function trailing(text: string, char: string): string {
  let end = text.length
  while (end > 0 && text[end - 1] === char) end--
  return text.slice(end)
}

/** `text` without the run of `char` at its end: `withoutTrailing('https://a/b//', '/')` is `'https://a/b'`. */
export function withoutTrailing(text: string, char: string): string {
  return text.slice(0, text.length - trailing(text, char).length)
}

/**
 * Replaces each Markdown link `[text](anything)` (or, with `image`, each `![text](anything)`) with what `render` gives
 * for its text. The text runs to the first `]`, the address to the first `)`. One pass, where a regular expression for
 * this backtracks on a long run of `[`.
 */
export function replaceLinks(text: string, image: boolean, render: (label: string) => string): string {
  const opener = image ? '![' : '['
  let out = ''
  let done = 0
  let from = 0
  for (let open = text.indexOf(opener, from); open !== -1; open = text.indexOf(opener, from)) {
    const close = text.indexOf(']', open + opener.length)
    if (close === -1) break
    // Every opener before this ] meets the same ], so the search goes on after it.
    from = close + 1
    if (text[close + 1] !== '(') continue
    const end = text.indexOf(')', close + 2)
    if (end === -1) break
    out += text.slice(done, open) + render(text.slice(open + opener.length, close))
    done = end + 1
    from = done
  }
  return out + text.slice(done)
}

/** A Markdown link with an address: `[text](address)` or `[text](<address>)`, where the text may escape `]` as `\]`. */
export interface AddressLink {
  /** The link's text as written, escapes and all. */
  text: string
  address: string
  start: number
  end: number
}

/**
 * The links in `markdown` whose address has no parentheses, white space, `<` or `>`, in order. One pass per `[`, where
 * a regular expression for this backtracks on a long run of `[` or `\`.
 */
export function addressLinks(markdown: string): AddressLink[] {
  const links: AddressLink[] = []
  let open = markdown.indexOf('[')
  while (open !== -1) {
    const link = addressLinkAt(markdown, open)
    if (link) links.push(link)
    open = markdown.indexOf('[', link ? link.end : open + 1)
  }
  return links
}

function addressLinkAt(markdown: string, open: number): AddressLink | undefined {
  let i = open + 1
  while (i < markdown.length && markdown[i] !== ']') {
    if (markdown[i] !== '\\') i++
    else if (i + 1 < markdown.length && !LINE_END.test(markdown[i + 1]!)) i += 2
    else return undefined
  }
  if (markdown[i] !== ']' || markdown[i + 1] !== '(') return undefined
  const close = i
  let at = close + 2
  if (markdown[at] === '<') at++
  const start = at
  while (at < markdown.length && !ADDRESS_STOP.test(markdown[at]!)) at++
  if (at === start) return undefined
  const address = markdown.slice(start, at)
  if (markdown[at] === '>') at++
  if (markdown[at] !== ')') return undefined
  return { text: markdown.slice(open + 1, close), address, start: open, end: at + 1 }
}

const LINE_END = /[\n\r\u2028\u2029]/
const ADDRESS_STOP = /[()<>\s]/

/** `markdown` with each link found by `addressLinks` replaced by `render(link)`. */
export function replaceAddressLinks(markdown: string, render: (link: AddressLink) => string): string {
  let out = ''
  let done = 0
  for (const link of addressLinks(markdown)) {
    out += markdown.slice(done, link.start) + render(link)
    done = link.end
  }
  return out + markdown.slice(done)
}

