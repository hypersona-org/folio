import MarkdownIt from 'markdown-it'

const inline = new MarkdownIt({ html: true })

/** What a reader sees of one line of Markdown, as the editor has it in its text: no marks, links or escapes. */
export function plainLine(markdown: string): string {
  const [line] = inline.parseInline(markdown, {})
  return (line?.children ?? []).map(({ type, content }) => type === 'text' || type === 'text_special' || type === 'code_inline' ? content : '').join('').trim()
}
