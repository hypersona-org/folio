import { describe, expect, it } from 'vitest'
import { mountSlide, renderDeck, withoutFetches } from './render'
import { proposed } from './tracked'

const HOSTILE = `---
marp: true
---

# Hello <script>window.ran = true</script>

<img src="x" onerror="window.ran = true">

<iframe src="https://evil.example"></iframe>

[click](javascript:window.ran=true)

![x](javascript:alert(1))

<!-- _backgroundImage: url('https://evil.example/track.png') -->
<style>section { background: url(https://evil.example/a.png) }</style>
`

function slideIn(svg: string, media = new Map()) {
  const target = document.createElement('div')
  mountSlide(target, svg, media)
  return target
}

describe('rendering a deck', () => {
  it('shows HTML and script in a deck as text, and builds nothing that runs or fetches', () => {
    const { slides, css } = renderDeck(HOSTILE)
    const slide = slideIn(slides[0]!)
    expect(slide.querySelector('script, iframe, object, embed, style, link')).toBeNull()
    expect(slide.textContent).toContain('<script>')
    const everything = [...slide.querySelectorAll('*')]
    expect(everything.some(el => [...el.attributes].some(a => a.name.startsWith('on')))).toBe(false)
    expect(everything.some(el => el.hasAttribute('href'))).toBe(false)
    expect(everything.some(el => (el.getAttribute('src') ?? '').length > 0)).toBe(false)
    expect(everything.some(el => /url\(/.test(el.getAttribute('style') ?? ''))).toBe(false)
    expect(css).not.toContain('evil.example')
    expect((window as unknown as { ran?: boolean }).ran).toBeUndefined()
  })

  it('drops CSS that spells an address through an escape or image-set()', () => {
    const css = withoutFetches('section { color: red; background: \\75 rl(https://evil.example/a.png); }\nh1 { background-image: image-set("https://evil.example/b.png" 1x); font-weight: 800 }')
    expect(css).not.toContain('evil.example')
    expect(css).toContain('color: red')
    expect(css).toContain('font-weight: 800')
  })

  it('turns each url() into none up to its first ), and keeps a data: address only right after url(', () => {
    expect(withoutFetches('a { background: url(https://x/a.png) } b { mask: URL( "https://x/b" ) }')).toBe('a { background: none } b { mask: none }')
    expect(withoutFetches('a { background: url(data:image/png;base64,AA) }')).toBe('a { background: url(data:image/png;base64,AA) }')
    expect(withoutFetches('a { background: url("data:image/png;base64,AA") }')).toBe('a { background: none }')
    expect(withoutFetches('a { background: url(https://x/a.png')).toBe('a { background: url(https://x/a.png')
  })

  it('drops a declaration with an escape and keeps the braces around it', () => {
    expect(withoutFetches('a{b:\\75 rl(x);c:d}e{f:IMAGE-SET("y" 1x)}')).toBe('a{c:d}e{}')
  })

  it('reads a long run of url( or declarations in time', () => {
    const started = performance.now()
    withoutFetches('url('.repeat(20_000))
    withoutFetches('a'.repeat(50_000) + '\\')
    expect(performance.now() - started).toBeLessThan(1000)
  })

  it('shows a fetched picture and a video, and a linked file without its address', () => {
    const markdown = '![Frost w:420](https://app.example/p/p1/r/photo)\n\n![video walk](https://app.example/p/p1/r/walk)\n\n[seed-order.pdf](https://app.example/p/p1/r/pdf)\n'
    const media = new Map([
      ['https://app.example/p/p1/r/photo', { kind: 'image' as const, name: 'photo.jpg', url: 'data:image/png;base64,iVBORw0KGgo=' }],
      ['https://app.example/p/p1/r/walk', { kind: 'video' as const, name: 'walk.mp4', url: 'blob:http://localhost:5180/1' }],
      ['https://app.example/p/p1/r/pdf', { kind: 'file' as const, name: 'seed-order.pdf' }],
    ])
    const slide = slideIn(renderDeck(markdown).slides[0]!, media)
    expect(slide.querySelector('img')!.getAttribute('src')).toBe('data:image/png;base64,iVBORw0KGgo=')
    expect(slide.querySelector('img')!.getAttribute('alt')).toBe('Frost')
    expect(slide.querySelector('video')!.getAttribute('src')).toBe('blob:http://localhost:5180/1')
    expect(slide.querySelector('.folio-file')!.textContent).toBe('seed-order.pdf')
  })

  it('never puts an address the deck chose into a picture', () => {
    const slide = slideIn(renderDeck('![x](https://elsewhere.example/a.png)\n').slides[0]!)
    expect(slide.querySelector('img')!.hasAttribute('src')).toBe(false)
  })

  it('marks a suggested line as a tracked insertion with a change bar', () => {
    const deck = '## Three beds\n\n- Bed 1: garlic\n- Bed 3: beans\n'
    const { markdown, placed } = proposed(deck, [{ id: 's1', anchor: '- Bed 3: beans\n', after: '- Shed roof in February\n' }])
    const target = document.createElement('div')
    mountSlide(target, renderDeck(markdown).slides[0]!, new Map(), placed.map(p => p.mark))
    const ins = target.querySelector('ins.folio-tracked')!
    expect(ins.textContent).toBe('Shed roof in February')
    expect(ins.closest('li')!.classList.contains('folio-changed')).toBe(true)
  })

  it('marks a replaced word as struck through beside its replacement', () => {
    const { markdown, placed } = proposed('## Plan\n\nOrder by Friday\n', [{ id: 's1', before: 'Friday', after: 'Thursday' }])
    const target = document.createElement('div')
    mountSlide(target, renderDeck(markdown).slides[0]!, new Map(), placed.map(p => p.mark))
    expect(target.querySelector('del.folio-tracked')!.textContent).toBe('Friday')
    expect(target.querySelector('ins.folio-tracked')!.textContent).toBe('Thursday')
  })
})
