import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (file: string) => readFileSync(file, 'utf8')
const block = (css: string, selector: string) => css.slice(css.indexOf(`${selector} {`), css.indexOf('\n}', css.indexOf(`${selector} {`)))

const css = read('src/suite/colours.css')
const tokens = (selector: string) => Object.fromEntries([...block(css, selector).matchAll(/(--f2-[\w-]+): ([^;]+);/g)].map(([, name, value]) => [name!, value!]))
const DAY = tokens(':root')
const NIGHT = { ...DAY, ...tokens(':root.night') }

function light(hex: string): number {
  const full = hex.length === 4 ? hex.replace(/[\da-f]/gi, '$&$&') : hex
  const [r, g, b] = [1, 3, 5].map(at => parseInt(full.slice(at, at + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
function contrast(words: string, ground: string): number {
  const [low, high] = [light(words), light(ground)].sort((a, b) => a - b)
  return (high! + 0.05) / (low! + 0.05)
}

describe.each([['day', DAY], ['night', NIGHT]])('the colours by %s', (_, all) => {
  const of = (name: string): string => {
    const value = all[`--f2-${name}`]!
    const other = /^var\(--f2-([\w-]+)\)$/.exec(value)
    return other === null ? value : of(other[1]!)
  }

  it.each([
    ...['text', 'muted', 'faint'].flatMap(words => ['bg', 'card', 'side', 'hover'].map(ground => [words, ground])),
    ['on-solid', 'solid'], ['on', 'agent'], ['on', 'blue'],
    ['agent', 'bg'], ['agent', 'agent-bg'], ['blue', 'blue-bg'], ['purple', 'purple-bg'], ['pink', 'pink-bg'],
    ...['red', 'orange', 'yellow', 'green'].flatMap(hue => [[`${hue}-text`, `${hue}-bg`], [`${hue}-text`, 'bg']]),
  ])('%s reads on %s', (words, ground) => {
    expect(contrast(of(words!), of(ground!))).toBeGreaterThanOrEqual(4.5)
  })
})

/**
 * A colour written in a style stays the same at night. These may: the first page and the legal texts are drawn by day
 * only, presenting is dark by itself, and a slide, a deck's cover and a face have colours of their own.
 */
const OWN: Record<string, RegExp | true> = {
  'src/suite/colours.css': true,
  'src/signed-out/SignedOut.vue': true,
  'src/legal/LegalPage.vue': true,
  'src/slides/PresentMode.vue': true,
  'src/slides/PresenterView.vue': true,
  'src/slides/slides.css': /--(ground|spark):/,
  'src/slides/SlidesApp.vue': /slides-theme-chip/,
  'src/home/home.css': /home-cover\.is-deck|home-slide/,
  'src/memories/memories.css': /mem-me/,
  'src/style.css': /--(night|paper|blue|violet|red|grey):|#1a1917|\.dot|:focus-visible|\.switch-note|\.move-note/,
}

it('no style has a colour of its own that the night cannot change', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).map(file => join('src', file)).filter(file => /\.(css|vue)$/.test(file))
  const found = files.filter(file => OWN[file] !== true).flatMap((file) => {
    const text = read(file)
    const styles = (file.endsWith('.vue') ? (/<style[\s\S]*<\/style>/.exec(text)?.[0] ?? '') : text).replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\("[^"]*"\)/g, '')
    return [...styles.matchAll(/([^{};]+)\{([^{}]*)\}/g)].flatMap(([, selector, body]) => body!.split(';')
      .filter(line => /#[\da-f]{3,8}\b/i.test(line) && !(OWN[file] as RegExp | undefined)?.test(`${selector} ${line}`))
      .map(line => `${file} ${selector!.trim()} {${line.trim()}}`))
  })
  expect(found).toEqual([])
})
