/**
 * A page keeps its title, icon and cover in YAML front matter at the top of its file too (docs 1.1.0, THU-1181), so a
 * person it is shared with sees them: the metadata of a shared file stays closed to them. The metadata still holds
 * them for search and the owner's lists. Docs writes both, reads the metadata first where it can read it, and the front
 * matter where there is none (a page shared with the person, a file from another app).
 *
 * Only a block of at least one line, with no blank line and every line `key: value`, closed by `---` on a line of its
 * own, counts as front matter. So a page that starts with a rule (`---`), as the editor writes it with an empty line
 * after, is left as it is. Lines Docs does not know, written by another app, are kept in their place. A YAML list
 * (`tags:` with `  - a` below) is not read as front matter: such a page is all Markdown to Docs.
 */

/** The fields a page keeps in its front matter. Absent means not set. */
export interface PageFront {
  title?: string
  icon?: string
  image?: string
}

const KEYS = ['title', 'icon', 'image'] as const
type Key = typeof KEYS[number]

const BLOCK = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/
const LINE = /^([A-Za-z_][\w-]*)[ \t]*:(.*)$/

interface Parsed {
  fields: PageFront
  /** The lines of the front matter that are not one of Docs's fields, in order. */
  others: string[]
  /** The page's Markdown without its front matter. */
  markdown: string
}

/** Splits a page's file into its front matter fields and its Markdown. A file without front matter is all Markdown. */
export function parse(body: string): Parsed {
  const match = BLOCK.exec(body)
  if (match === null) return { fields: {}, others: [], markdown: body }
  const lines = (match[1] ?? '').split(/\r?\n/)
  const fields: PageFront = {}
  const others: string[] = []
  for (const line of lines) {
    const pair = LINE.exec(line)
    if (pair === null) return { fields: {}, others: [], markdown: body }
    const key = pair[1] as string
    if ((KEYS as readonly string[]).includes(key)) {
      const value = unquoted((pair[2] ?? '').trim())
      if (value !== '') fields[key as Key] = value
    }
    else {
      others.push(line)
    }
  }
  return { fields, others, markdown: body.slice(match[0].length) }
}

/** The Markdown the editor shows: the file without its front matter. */
export function markdownOf(body: string): string {
  return parse(body).markdown
}

/**
 * The file for a page: front matter with the given fields, any other lines the file had, then the Markdown. Without
 * fields or other lines the file is the Markdown alone.
 */
export function withFront(body: string, fields: PageFront, markdown?: string): string {
  const parsed = parse(body)
  const text = markdown ?? parsed.markdown
  const lines = [
    ...KEYS.flatMap(key => {
      const value = fields[key]?.trim()
      return value ? [`${key}: ${quoted(value)}`] : []
    }),
    ...parsed.others,
  ]
  return lines.length === 0 ? text : `---\n${lines.join('\n')}\n---\n${text}`
}

/** A value as YAML: in double quotes, so a colon, a hash or a leading symbol in a title stays text. */
function quoted(value: string): string {
  return JSON.stringify(value.replace(/[\r\n]+/g, ' '))
}

function unquoted(value: string): string {
  if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
    try {
      const read: unknown = JSON.parse(value)
      return typeof read === 'string' ? read : value
    }
    catch {
      return value.slice(1, -1)
    }
  }
  if (value.startsWith('\'') && value.endsWith('\'') && value.length >= 2) return value.slice(1, -1).replace(/''/g, '\'')
  // A plain value ends where a comment starts: a hash after a space or a tab.
  const comment = value.search(/[ \t]#/)
  return comment === -1 ? value : value.slice(0, comment).trimEnd()
}
