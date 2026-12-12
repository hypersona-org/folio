import { describe, expect, it } from 'vitest'
import { addressLinks, replaceAddressLinks, replaceLinks, trailing, withoutTrailing } from './text'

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

describe('replaceLinks', () => {
  const braces = (label: string) => `{${label}}`
  it('replaces each link with what render gives for its text', () => {
    expect(replaceLinks('See [the plan](https://a/b) and [](x).', false, braces)).toBe('See {the plan} and {}.')
    expect(replaceLinks('[a [b](c)', false, braces)).toBe('{a [b}')
  })
  it('replaces images only with image', () => {
    expect(replaceLinks('![cat](c.png) [dog](d)', true, () => '#')).toBe('# [dog](d)')
  })
  it('leaves text without a whole link alone', () => {
    expect(replaceLinks('[a] (b) [a](b [[[[', false, braces)).toBe('[a] (b) [a](b [[[[')
  })
})

describe('addressLinks', () => {
  it('reads the text, the address and where the link is', () => {
    expect(addressLinks('- [Plant \\] garlic](<https://x/t/1>) ok')).toEqual([
      { text: 'Plant \\] garlic', address: 'https://x/t/1', start: 2, end: 36 },
    ])
  })
  it('refuses an address with a space or parentheses, and a text that ends in a lone backslash', () => {
    expect(addressLinks('[a](b c) [a](b(c)) [a\\')).toEqual([])
    expect(addressLinks('[a](<>) [a](<b)')).toEqual([{ text: 'a', address: 'b', start: 8, end: 15 }])
  })
  it('replaces each link with what render gives', () => {
    expect(replaceAddressLinks('[a](b) and [c](d)', link => link.text)).toBe('a and c')
  })
})
