import { describe, expect, it } from 'vitest'
import { readable } from './track'

describe('readable', () => {
  it('shows a link as its text and an image as one mark', () => {
    expect(readable('See ![map](m.png) and [the plan](https://a/b).')).toBe('See ￼ and the plan.')
  })
  it('drops heading, list and task marks, and emphasis', () => {
    expect(readable('## Plan\n- [x] **Buy** seeds\n  * _water_')).toBe('Plan\nBuy seeds\nwater')
  })
  it('keeps blank lines before a list', () => {
    expect(readable('Intro\n\n- one')).toBe('Intro\n\none')
  })
})
