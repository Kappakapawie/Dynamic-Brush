import { describe, expect, it } from 'vitest'
import { defaultBrush, type Brush } from '../src/engine/brush'
import { MATERIALS, materialBrush } from '../src/engine/material'
import { makeGrain } from '../src/engine/grain'
import { defaultPath, type Path, point } from '../src/engine/path'
import { makeCanvas, renderStroke, textureMode } from '../src/engine/raster'
import { planDual, planStroke } from '../src/engine/stroke'
import { makeTip, tipRecipe } from '../src/engine/tip'

const brush = (over: Partial<Brush>): Brush => ({ ...defaultBrush(), smoothing: 0, ...over } as Brush)
const line: Path = { points: [point(20, 50), point(180, 50)], hasTilt: false }
const ctx = { fg: [0, 0, 0] as [number, number, number], bg: [1, 0, 0] as [number, number, number], scale: 1 }
const lum = (c: ReturnType<typeof makeCanvas>, x: number, y: number) => c.rgb[(y * c.w + x) * 3]

function paint(b: Brush, path = line) {
  const c = makeCanvas(200, 100)
  renderStroke(c, b, planStroke(b, path, 3), { ...ctx, dual: planDual(b, path, 3) })
  return c
}

describe('tips and grain', () => {
  it('tips are deterministic, in range and painted in the middle', () => {
    for (const m of MATERIALS) {
      const t = makeTip(tipRecipe(materialBrush(m.id)))
      expect(t.data.every((v) => v >= 0 && v <= 1)).toBe(true)
      expect(Math.max(...t.data)).toBeGreaterThan(0.3)
      expect(t.data[0]).toBeLessThan(0.05) // corner is empty
    }
  })

  it('grain covers the full 0..1 range', () => {
    const g = makeGrain({ type: 'paper', seed: 5 })
    expect(Math.min(...g.data)).toBeCloseTo(0)
    expect(Math.max(...g.data)).toBeCloseTo(1)
  })
})

describe('renderStroke', () => {
  it('a hard round tip paints a solid line and leaves paper elsewhere', () => {
    const c = paint(brush({ size: 20, tipHardness: 1, tipRoughness: 0, sizeControl: 'off', spacing: 0.05 }))
    expect(lum(c, 100, 50)).toBeLessThan(0.02) // black ink on the path
    expect(lum(c, 100, 5)).toBe(1) // paper far away
  })

  it('opacity caps the stroke without build-up', () => {
    const c = paint(brush({ size: 20, tipHardness: 1, tipRoughness: 0, sizeControl: 'off', opacity: 0.5, flow: 1 }))
    expect(lum(c, 100, 50)).toBeCloseTo(0.5, 1)
  })

  it('texture depth 0 looks the same as no texture', () => {
    const plain = brush({ size: 20, sizeControl: 'off' })
    const textured = brush({ size: 20, sizeControl: 'off', grainOn: true, grainDepth: 0, grainMode: 'subtract' })
    expect(Array.from(paint(textured).rgb)).toEqual(Array.from(paint(plain).rgb))
  })

  it('texture with depth breaks up a solid stroke', () => {
    const c = paint(brush({ size: 30, tipHardness: 1, tipRoughness: 0, sizeControl: 'off', grainOn: true, grainDepth: 1, grainMode: 'subtract' }))
    const row = Array.from({ length: 100 }, (_, i) => lum(c, 50 + i, 50))
    expect(Math.max(...row) - Math.min(...row)).toBeGreaterThan(0.3)
  })

  it('every texture mode leaves values in range', () => {
    for (const m of ['multiply', 'subtract', 'darken', 'overlay', 'colorDodge', 'colorBurn', 'linearBurn', 'hardMix', 'height', 'linearHeight'])
      for (const v of [0, 0.3, 1]) for (const t of [0, 0.5, 1]) {
        const out = textureMode(m, v, t, 0.7)
        expect(out).toBeGreaterThanOrEqual(0)
        expect(out).toBeLessThanOrEqual(1)
      }
  })

  it('colour variation toward the background colour adds red', () => {
    const c = paint(brush({ size: 20, tipHardness: 1, sizeControl: 'off', colorOn: true, fgbgJitter: 1, spacing: 0.3 }), defaultPath(200, 100))
    let red = 0
    for (let i = 0; i < c.w * c.h; i++) red = Math.max(red, c.rgb[i * 3] - c.rgb[i * 3 + 1])
    expect(red).toBeGreaterThan(0.2)
  })

  it('is deterministic', () => {
    const b = materialBrush('charcoal')
    expect(Array.from(paint(b).rgb)).toEqual(Array.from(paint(b).rgb))
  })
})

describe('strength-dependent modes (Height, Linear Height, Hard Mix)', () => {
  it('paint solid at full strength, as Photoshop does', () => {
    for (const m of ['height', 'linearHeight', 'hardMix'])
      for (const t of [0, 0.3, 1]) expect(textureMode(m, 1, t, 0.85, 1)).toBeCloseTo(1, 5)
  })
  it('only reach the high points when the paint is weak', () => {
    for (const m of ['height', 'linearHeight', 'hardMix']) {
      expect(textureMode(m, 1, 0.1, 1, 0.4)).toBeLessThan(0.2)
      expect(textureMode(m, 1, 0.95, 1, 0.4)).toBeGreaterThan(0.8)
    }
  })
})

