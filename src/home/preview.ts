import { replaceLinks } from '@/text'

/** The first words of a page as plain text, for its card when the page has no cover. */
export function firstWords(markdown: string, length = 220): string {
  const text = replaceLinks(replaceLinks(markdown, true, () => ''), false, label => label)
    .split('\n')
    .filter(line => !/^\s*(```|\||:?-{3,}|\[![A-Z]+\])/.test(line))
    .map(line => line.replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+/, '').replace(/^\[[ xX]\]\s+/, '').replace(/[*_`~]/g, '').trim())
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
