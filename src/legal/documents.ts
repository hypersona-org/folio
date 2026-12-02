import MarkdownIt from 'markdown-it'

/**
 * The legal documents of Folio and Chronicle: their short terms, privacy notice and list of providers. The text is
 * Markdown under legal/ in this app's folder, one file per document, so a change to a text is a reviewable change to
 * one .md file. The file name is the address: legal/terms.md is shown at /legal/terms on each app's own host, in that
 * app's own look (LegalPage.vue). The lines between the --- marks at the top of a file say how the document is listed
 * and which version it is. Hypersona's own documents are not here: the Hypersona service shows those.
 */
export interface LegalDocument {
  /** The file name without .md, and the last part of the address. */
  slug: string
  title: string
  /** The short name in the list of documents. */
  nav: string
  order: number
  version: string
  /** The date of this version, as yyyy-mm-dd. */
  date: string
  /** A draft says so at the top. */
  status: 'draft' | 'published'
  /** The text, as HTML with no script, no inline style and no raw HTML from the file. */
  html: string
}

const markdown = new MarkdownIt({ html: false, linkify: true })
// An email address becomes a link. A bare host name does not: write a full address to link to a site.
markdown.linkify.set({ fuzzyLink: false, fuzzyEmail: true })

// A table scrolls sideways inside its own box on a narrow screen, so the page never does.
markdown.renderer.rules.table_open = () => '<div class="legal-table"><table>\n'
markdown.renderer.rules.table_close = () => '</table></div>\n'

const open = markdown.renderer.rules.link_open
  ?? ((tokens, index, options, _env, self) => self.renderToken(tokens, index, options))
markdown.renderer.rules.link_open = (tokens, index, options, env, self) => {
  const token = tokens[index]
  const href = String(token.attrGet('href') ?? '')
  // Another document of the apps is linked by its file, so the link also works where the files are read as files.
  const file = /^([a-z][a-z-]*)\.md$/.exec(href)
  if (file) token.attrSet('href', `/legal/${file[1]}`)
  else if (/^https?:/.test(href)) token.attrSet('rel', 'noopener noreferrer')
  return open(tokens, index, options, env, self)
}

function field(meta: Map<string, string>, slug: string, name: string): string {
  const value = meta.get(name)
  if (!value) throw new Error(`legal/${slug}.md misses the line "${name}:"`)
  return value
}

/** Reads one file under legal/. It throws, and so fails the tests and the build, on a file it cannot read. */
export function readLegal(slug: string, source: string): LegalDocument {
  const parts = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source.replaceAll('\r\n', '\n'))
  if (!parts) throw new Error(`legal/${slug}.md must start with a block of lines between --- marks`)
  const meta = new Map<string, string>()
  for (const line of parts[1].split('\n')) {
    const colon = line.indexOf(':')
    if (colon < 1) continue
    const value = line.slice(colon + 1).trim()
    const quoted = value.length > 1 && value.startsWith('"') && value.endsWith('"')
    meta.set(line.slice(0, colon).trim(), quoted ? value.slice(1, -1) : value)
  }
  const status = field(meta, slug, 'status')
  if (status !== 'draft' && status !== 'published') throw new Error(`legal/${slug}.md: status is draft or published`)
  return {
    slug,
    title: field(meta, slug, 'title'),
    nav: field(meta, slug, 'nav'),
    order: Number(field(meta, slug, 'order')),
    version: field(meta, slug, 'version'),
    date: field(meta, slug, 'date'),
    status,
    html: markdown.render(parts[2]),
  }
}

const files = import.meta.glob<string>('../../legal/*.md', { query: '?raw', import: 'default', eager: true })

/** Every document, in the order they are listed. legal/README.md is about the folder and is not a document. */
export const LEGAL: LegalDocument[] = Object.entries(files)
  .map(([path, source]) => ({ slug: path.slice(path.lastIndexOf('/') + 1, -'.md'.length), source }))
  .filter(file => file.slug !== 'README')
  .map(file => readLegal(file.slug, file.source))
  .sort((a, b) => a.order - b.order)

/** The date as people write it, such as "22 November 2026". */
export function longDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}
