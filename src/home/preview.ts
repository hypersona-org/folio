import { replaceLinks } from '@/text'

/** A character after a backslash is itself in Markdown. It is set aside while the marks go, and put back after. */
const ESCAPED = /\\([!-/:-@[-`{-~])/g
const ASIDE = 0xE000
const setAside = (_all: string, char: string) => String.fromCharCode(ASIDE + char.charCodeAt(0))
const putBack = (text: string) => text.replace(/[\uE021-\uE07E]/g, char => String.fromCharCode(char.charCodeAt(0) - ASIDE))

/** A line without the marks of Markdown and HTML. An underscore inside a word, as in snake_case, is no mark, and an address stays. */
const unmarked = (line: string) => putBack(line
  .replace(ESCAPED, setAside)
  .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+/, '')
  .replace(/^\[[ xX]\]\s+/, '')
  .replace(/<((?:[a-z][a-z\d+.-]*:|[^\s<>@]+@)[^\s<>]*)>/gi, '$1')
  .replace(/<br\s*\/?>/gi, ' ')
  .replace(/<\/?[a-z][^<>]*>/gi, '')
  .replace(/[*`~]|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, '')).trim()

/** The first words of a page as plain text, for its card when the page has no cover. */
export function firstWords(markdown: string, length = 220): string {
  const text = replaceLinks(replaceLinks(markdown, true, () => ''), false, label => label)
    .split('\n')
    .filter(line => !/^\s*(```|\||:?-{3,}|\[![A-Z]+\])/.test(line))
    .map(unmarked)
    .filter(line => line !== '')
    .join('\n')
  if (text.length <= length) return text
  const space = text.lastIndexOf(' ', length)
  return `${text.slice(0, space > 0 ? space : length)}…`
}

/** "Good morning" before noon, "Good afternoon" until six, "Good evening" after. The night belongs to the evening. */
export function greeting(now: Date): string {
  const hour = now.getHours()
  if (hour >= 5 && hour < 12) return 'Good morning'
  return hour >= 12 && hour < 18 ? 'Good afternoon' : 'Good evening'
}
