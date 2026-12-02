import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Safari on iOS takes the first tap on an element as a hover when :hover reveals content, so a button revealed on
// hover needs a second tap. A rule that shows something on hover belongs inside @media (hover: hover).
const css = readFileSync(join(import.meta.dirname, 'style.css'), 'utf8')

/** The selectors of each rule outside any @media block that sets opacity, visibility or display. */
function revealsOutsideHoverMedia(): string[] {
  const outside = css.replace(/@media\s*\(hover:\s*hover\)\s*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '')
  const rules = [...outside.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  return rules
    .filter(([, selector, body]) => selector.includes(':hover') && /\b(opacity|visibility|display)\s*:/.test(body))
    .map(([, selector]) => selector.trim())
}

describe('Touch screens', () => {
  it('reveals nothing on hover outside @media (hover: hover)', () => {
    expect(revealsOutsideHoverMedia()).toEqual([])
  })

  it('shows the delete buttons of steps and fields at once where there is no hover', () => {
    expect(css).toMatch(/@media \(hover: none\) \{\s*\.step \.clear,\s*\.field \.clear \{\s*opacity: 1;/)
  })
})
