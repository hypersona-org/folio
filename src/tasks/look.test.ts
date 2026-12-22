import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lookOf } from './look'

const PUBLIC = join(import.meta.dirname, '..', '..', 'public')

describe('the look of a list', () => {
  it('takes the cover and icon from a word of the name it knows, also in the plural', () => {
    expect(lookOf('Garden tasks')).toEqual({ icon: '🌱', cover: '/covers/garden.svg' })
    expect(lookOf('Our RECIPES, for work')).toEqual({ icon: '🍳', cover: '/covers/sand.svg' })
    // Home says the least, so any other word it knows goes first.
    expect(lookOf('Home renovation').icon).toBe('🔨')
    expect(lookOf('Home').icon).toBe('🏠')
  })

  it('knows whole words only, so a name never gets the icon of a word inside another', () => {
    expect(lookOf('Carpet samples').icon).not.toBe('🚗')
    expect(lookOf('Carpet samples').icon).not.toBe('🐾')
  })

  it('gives any other name one of the covers and a plain icon, the same each time', () => {
    for (const name of ['Lisbon in May', 'Zaterdag', '2027', '買い物', '…']) {
      const look = lookOf(name)
      expect(lookOf(` ${name.toUpperCase()} `)).toEqual(look)
      expect(look.icon).not.toBe('')
      expect(existsSync(join(PUBLIC, look.cover)), look.cover).toBe(true)
    }
    expect(new Set(['One', 'Two', 'Three', 'Four', 'Five', 'Six'].map(name => lookOf(name).cover)).size).toBeGreaterThan(2)
  })
})
