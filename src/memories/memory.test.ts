import { describe, expect, it } from 'vitest'
import { OTHER, day, groupOf, kindAddress, plain, split, writerName } from './memory'

describe('a memory in words', () => {
  it('names the writer as people know it, and an address not at all', () => {
    expect(writerName('claude')).toBe('Claude')
    expect(writerName('ChatGPT')).toBe('ChatGPT')
    expect(writerName('Le Chat')).toBe('Le Chat')
    expect(writerName('https://agent.example/client.json')).toBeUndefined()
    expect(writerName(' ')).toBeUndefined()
    expect(writerName(undefined)).toBeUndefined()
  })

  it('says the day, and the year when it is another one', () => {
    const now = new Date('2026-12-22T12:00:00Z')
    expect(day('2026-12-20T12:00:00Z', now)).toBe('20 December')
    expect(day('2025-11-14T12:00:00Z', now)).toBe('14 November 2025')
    expect(day('soon', now)).toBeUndefined()
    expect(day(undefined, now)).toBeUndefined()
  })

  it('groups by kind, and puts a memory without a known kind under Other', () => {
    expect(groupOf(kindAddress('Person'))).toBe('People')
    expect(groupOf('https://example.org/Mood')).toBe(OTHER)
    expect(groupOf(undefined)).toBe(OTHER)
  })

  it('shows the text without front matter and Markdown marks', () => {
    const body = '---\nname: short-answers\ndescription: "Likes short answers"\n---\n\n## Answers\n\nLikes **short** ones.\n'
    expect(plain(body)).toBe('Answers\n\nLikes short ones.')
    expect(split(body)).toEqual({ front: '---\nname: short-answers\ndescription: "Likes short answers"\n---\n', text: '## Answers\n\nLikes **short** ones.' })
    expect(plain('---\ndescription: "Likes short answers"\n---\n')).toBe('Likes short answers')
    expect(plain('')).toBe('')
  })
})
