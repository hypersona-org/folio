import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const plain = (css: string) => css.replace(/\s+/g, ' ').trim()

it('keeps our copy of the drag and drop rules equal to the ones the library would add to the page', () => {
  const ours = readFileSync('src/tasks/dnd.css', 'utf8')
  const copy = ours.slice(ours.indexOf('/* dnd-kit:feedback */') + '/* dnd-kit:feedback */'.length, ours.indexOf('/* dnd-kit:end */'))
  // The library builds its rules from a template in its source. The names it fills in are part of what is checked.
  const source = readFileSync('node_modules/@dnd-kit/dom/index.js', 'utf8')
  const template = /var CSS_RULES = `([^`]+)`/.exec(source)?.[1] ?? ''
  const names: Record<string, string> = {
    ATTRIBUTE: 'data-dnd-dragging',
    PLACEHOLDER_ATTRIBUTE: 'data-dnd-placeholder',
    DROPPING_ATTRIBUTE: 'data-dnd-dropping',
    ATTR_PREFIX: 'data-dnd-',
    CSS_PREFIX: '--dnd-',
  }
  const theirs = template.replace(/\$\{(\w+)\}/g, (_, name: string) => names[name] ?? `\${${name}}`)
  expect(source).toContain('var ATTR_PREFIX = "data-dnd-"')
  expect(source).toContain('var CSS_PREFIX = "--dnd-"')
  expect(theirs).not.toBe('')
  expect(plain(copy)).toBe(plain(theirs))
})
