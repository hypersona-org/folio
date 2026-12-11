import { describe, expect, it } from 'vitest'
import { trailing, withoutTrailing } from './text'

describe('trailing', () => {
  it('returns the run of the character at the end', () => {
    const cases = [['', ''], ['x', ''], ['x\n', '\n'], ['\n', '\n'], ['x\n\n\n', '\n\n\n'], ['\nx\n', '\n'], ['x \n', '\n'], ['x\n ', ''], ['a\nb', '']]
    for (const [text, expected] of cases) expect(trailing(text!, '\n')).toBe(expected)
  })
})

describe('withoutTrailing', () => {
  it('drops the run of the character at the end', () => {
    const cases = [['', ''], ['/', ''], ['///', ''], ['a/', 'a'], ['a//', 'a'], ['/a', '/a'], ['a/b/', 'a/b'], ['a/ ', 'a/ '], ['https://a/b//', 'https://a/b']]
    for (const [text, expected] of cases) expect(withoutTrailing(text!, '/')).toBe(expected)
  })
})
