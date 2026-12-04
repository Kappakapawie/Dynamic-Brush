import { describe, expect, it } from 'vitest'
import { clickTheme, nextColours, themeOf, THEMES } from '../src/ui/themes'

const nature = THEMES.find((t) => t.id === 'nature')!

describe('palettes with several brush colours', () => {
  it('every palette has at least three different brush colours, the first is its fg', () => {
    for (const t of THEMES) {
      expect(new Set(t.brushes).size).toBeGreaterThanOrEqual(3)
      expect(t.fg).toBe(t.brushes[0])
    }
  })
  it('clicking a palette starts on its first brush colour, clicking it again moves on and wraps', () => {
    let c = clickTheme(nature, { fg: '#000000', bg: '#ffffff', paper: '#ffffff' })
    expect(c).toEqual({ fg: nature.brushes[0], bg: nature.bg, paper: nature.paper })
    const seen = [c.fg]
    for (let i = 0; i < nature.brushes.length; i++) { c = clickTheme(nature, c); seen.push(c.fg) }
    expect(seen.slice(0, -1)).toEqual(nature.brushes)
    expect(seen.at(-1)).toBe(nature.brushes[0])
  })
  it('shuffle goes through all brush colours of a palette, then the next palette', () => {
    let c = clickTheme(THEMES[0], { fg: '#000000', bg: '#ffffff', paper: '#ffffff' })
    for (let i = 1; i < THEMES[0].brushes.length; i++) { c = nextColours(c); expect(themeOf(c)).toEqual({ theme: THEMES[0], k: i }) }
    c = nextColours(c)
    expect(themeOf(c)).toEqual({ theme: THEMES[1], k: 0 })
  })
  it('shuffle wraps from the last palette to the first', () => {
    const last = THEMES.at(-1)!
    expect(themeOf(nextColours({ fg: last.brushes.at(-1)!, bg: last.bg, paper: last.paper }))).toEqual({ theme: THEMES[0], k: 0 })
  })
})
