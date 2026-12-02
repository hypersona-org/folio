import { describe, expect, it } from 'vitest'
import { sortedTags } from './tags'

describe('the tags of a to-do', () => {
  it('show by the alphabet whatever order storage gives them in, with numbers counted', () => {
    expect(sortedTags(['errand', 'Bed 10', 'Bed 2'])).toEqual(['Bed 2', 'Bed 10', 'errand'])
    expect(sortedTags(['Bed 2', 'errand', 'Bed 10'])).toEqual(['Bed 2', 'Bed 10', 'errand'])
  })

  it('are none for a to-do without tags, and the stored tags are left as they are', () => {
    const stored = ['b', 'a']
    expect(sortedTags(undefined)).toEqual([])
    expect(sortedTags(stored)).toEqual(['a', 'b'])
    expect(stored).toEqual(['b', 'a'])
  })
})
