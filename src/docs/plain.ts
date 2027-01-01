import MarkdownIt from 'markdown-it'
import { trailing } from '../text'

const inline = new MarkdownIt({ html: true })

/**
 * What a reader sees of one line of Markdown, as the editor has it in its text: no marks, links or escapes. A single
 * backslash at its end stands for a line break, and is no part of the words.
 */
export function plainLine(markdown: string): string {
  const [line] = inline.parseInline(trailing(markdown, '\\').length % 2 === 1 ? markdown.slice(0, -1) : markdown, {})
  return (line?.children ?? []).map(({ type, content }) => type === 'text' || type === 'text_special' || type === 'code_inline' ? content : '').join('').trim()
}
