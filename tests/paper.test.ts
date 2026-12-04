import { describe, expect, it } from 'vitest'
import { fitPaper, isDarkPaper } from '../src/engine/brush'
import { materialBrush } from '../src/engine/material'
import type { RGB } from '../src/engine/raster'
import { renderScene } from '../src/ui/scene'

const forest = { fg: [0.61, 0.81, 0.48] as RGB, bg: [0.18, 0.42, 0.31] as RGB, paper: [0.07, 0.1, 0.09] as RGB }
/** How much lighter than the paper the lightest stroke pixel gets. */
function lift(b: ReturnType<typeof materialBrush>): number {
  const c = renderScene(b, 3, { w: 120, h: 72, ...forest, plain: true, step: 'tip', scribble: [] })
  let best = 0
  for (let i = 0; i < c.rgb.length; i += 3) best = Math.max(best, (c.rgb[i] + c.rgb[i + 1] + c.rgb[i + 2]) / 3 - 0.087)
  return best
}

describe('dark paper (light brush colours stay light)', () => {
  it('tells dark paper from light', () => {
    expect(isDarkPaper(forest.paper)).toBe(true)
    expect(isDarkPaper([0.96, 0.95, 0.91])).toBe(false)
  })

  it('darkening blend modes swap to their lightening twin on dark paper, and back on light paper', () => {
    const pairs = [['multiply', 'screen'], ['darken', 'lighten'], ['colorBurn', 'colorDodge'], ['linearBurn', 'linearDodge']]
    for (const [dark, light] of pairs) {
      const b = { ...materialBrush('ink'), blendMode: dark }
      expect(fitPaper(b, true).blendMode).toBe(light)
      expect(fitPaper(fitPaper(b, true), false).blendMode).toBe(dark)
      expect(fitPaper(b, false)).toBe(b)
    }
    const normal = materialBrush('ink')
    expect(fitPaper(normal, true)).toBe(normal)
  })

  it('every blend mode, fitted, paints visibly lighter than dark paper', () => {
    for (const mode of ['multiply', 'darken', 'colorBurn', 'linearBurn']) {
      const b = { ...materialBrush('ink'), blendMode: mode }
      expect(lift(b), `${mode} unfitted`).toBeLessThan(0.05) // the bug: dark on dark
      expect(lift(fitPaper(b, true)), `${mode} fitted`).toBeGreaterThan(mode === 'colorBurn' ? 0.15 : 0.3) // dodge lifts dark paper less
    }
  })
})
