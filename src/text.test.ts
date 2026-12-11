import { describe, expect, it } from 'vitest'
import { trailing, withoutTrailing } from './text'

describe('trailing', () => {
  it('returns the run of the character at the end', () => {
    expect(trailing('a\n\n', '\n')).toBe('\n\n')
    expect(trailing('a\nb', '\n')).toBe('')
    expect(trailing('', '\n')).toBe('')
    expect(trailing('\n\n', '\n')).toBe('\n\n')
  })

  it('matches the regular expression it replaces', () => {
    for (const text of ['', 'x', 'x\n', '\n', 'x\n\n\n', '\nx\n', 'x \n', 'x\n ']) {
      expect(trailing(text, '\n')).toBe(/\n*$/.exec(text)?.[0])
    }
  })
})

describe('withoutTrailing', () => {
  it('drops the run of the character at the end', () => {
    expect(withoutTrailing('https://a/b//', '/')).toBe('https://a/b')
    expect(withoutTrailing('https://a/b', '/')).toBe('https://a/b')
    expect(withoutTrailing('///', '/')).toBe('')
  })

  it('matches the regular expression it replaces', () => {
    for (const text of ['', '/', 'a/', 'a//', '/a', 'a/b/', 'a/ ']) {
      expect(withoutTrailing(text, '/')).toBe(text.replace(/\/+$/, ''))
    }
  })
})
