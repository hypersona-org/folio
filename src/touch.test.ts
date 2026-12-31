import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Safari on iOS takes the first tap on an element as a hover when :hover reveals content, so a button revealed on
// hover needs a second tap. A rule that shows something on hover belongs inside @media (hover: hover).
const read = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8')
const card = read('tasks/card.css')

/** The selectors of each rule outside any @media block that sets opacity, visibility or display. */
function revealsOutsideHoverMedia(css: string): string[] {
  const outside = css.replace(/@media\s*\(hover:\s*hover\)\s*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '')
  const rules = [...outside.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  return rules
    .filter(([, selector, body]) => selector.includes(':hover') && /\b(opacity|visibility|display)\s*:/.test(body))
    .map(([, selector]) => selector.trim())
}

describe('Touch screens', () => {
  it.each(['style.css', 'tasks/tasks.css', 'tasks/card.css'])('reveals nothing on hover outside @media (hover: hover) in %s', (file) => {
    expect(revealsOutsideHoverMedia(read(file))).toEqual([])
  })

  it('hides the delete button of a step only where there is hover', () => {
    const hides = [...card.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector, body]) => selector.includes('.detail-off') && /opacity\s*:\s*0/.test(body))
    expect(hides).toHaveLength(1)
    expect(card).toMatch(/@media \(hover: hover\) \{\s*\.detail-step:not\(:hover, :focus-within\) \.detail-off \{\s*opacity: 0;/)
  })
})
