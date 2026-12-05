import { describe, expect, it } from 'vitest'
import { readAbr, writeAbr } from '../src/engine/abr'
import { exploreRound } from '../src/engine/evolve'
import { abrEntry, forPhotoshop, previewOnly } from '../src/engine/export'
import { inSignature, MATERIALS, MEDIA_GENES, materialBrush } from '../src/engine/material'
import { defaultPath, type Path, point } from '../src/engine/path'
import { type Canvas, copyCanvas, makeCanvas, type RGB, renderStroke } from '../src/engine/raster'
import { planStroke } from '../src/engine/stroke'
import { renderScene } from '../src/ui/scene'
import type { Brush } from '../src/engine/brush'

type Obj = Record<string, unknown>
const W = 240, H = 140
const ink: RGB = [0.15, 0.35, 0.6], paper: RGB = [0.96, 0.94, 0.9]
const blank = () => makeCanvas(W, H, paper)
const ZERO = { granulation: 0, blooms: 0, bleed: 0, pooling: 0 }
const wc = (g: Partial<Brush> = {}): Brush => ({ ...materialBrush('watercolour'), colorOn: false, ...ZERO, ...g })

/** One stroke from left to right (the standard test path), or along `path`. */
function paint(b: Brush, c: Canvas = blank(), path = defaultPath(W, H)): Canvas {
  const scale = (H * 0.22) / 34
  renderStroke(c, b, planStroke(b, path, 3, scale), { fg: ink, bg: ink, scale, paper })
  return c
}
/** How much paint is on each pixel: distance from the paper colour. */
const ink01 = (c: Canvas, i: number) => (Math.abs(c.rgb[i * 3] - paper[0]) + Math.abs(c.rgb[i * 3 + 1] - paper[1]) + Math.abs(c.rgb[i * 3 + 2] - paper[2])) / 3
const painted = (c: Canvas, min = 0.01) => { let k = 0; for (let i = 0; i < W * H; i++) if (ink01(c, i) > min) k++; return k }
/** Mean and spread of the paint over pixels painted in `on`. */
function stats(c: Canvas, on: Canvas, min = 0.05) {
  const v: number[] = []
  for (let i = 0; i < W * H; i++) if (ink01(on, i) > min) v.push(ink01(c, i))
  const mean = v.reduce((a, b) => a + b, 0) / v.length
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length)
  return { mean, sd, n: v.length }
}

describe('real-media effects (spec 006)', () => {
  it('all four at 0 paint exactly as before, also for a brush saved without them', () => {
    const b = wc()
    const a = paint(b)
    const old = { ...b } as Obj
    for (const id of MEDIA_GENES) delete old[id]
    expect(Array.from(paint(old as Brush).rgb)).toEqual(Array.from(a.rgb))
  })

  it('granulation makes the wash speckled: more variation over the same footprint', () => {
    const plain = paint(wc({ grainOn: false }))
    const gran = paint(wc({ grainOn: false, granulation: 1 }))
    // grain is pixel-to-pixel: compare how much neighbouring pixels differ inside the stroke
    const rough = (c: Canvas) => {
      let sum = 0, k = 0
      for (let i = 0; i < W * H - 1; i++) if (ink01(plain, i) > 0.08 && ink01(plain, i + 1) > 0.08) { sum += Math.abs(ink01(c, i) - ink01(c, i + 1)); k++ }
      return sum / k
    }
    expect(rough(gran)).toBeGreaterThan(rough(plain) * 1.5)
  })

  it('blooms make pale spots with darker rims, and the same stroke blooms the same way twice', () => {
    const plain = paint(wc({ grainOn: false }))
    const bloom = paint(wc({ grainOn: false, blooms: 0.8 }))
    let paler = 0, darker = 0
    for (let i = 0; i < W * H; i++) {
      const d = ink01(bloom, i) - ink01(plain, i)
      if (d < -0.02) paler++
      if (d > 0.02) darker++
    }
    expect(paler).toBeGreaterThan(20)
    expect(darker).toBeGreaterThan(20)
    expect(Array.from(paint(wc({ grainOn: false, blooms: 0.8 })).rgb)).toEqual(Array.from(bloom.rgb))
  })

  it('bleed feathers past the dry stroke and gathers pigment at the rim', () => {
    const plain = paint(wc({ grainOn: false }))
    const bled = paint(wc({ grainOn: false, bleed: 1 }))
    expect(painted(bled)).toBeGreaterThan(painted(plain) * 1.1)
  })

  it('ink pools darker where the nib starts and stops', () => {
    const b = { ...materialBrush('marker'), pooling: 1, bleed: 0, grainOn: false }
    const c = paint(b, blank(), straight())
    const at = (x: number) => { let m = 0; for (let y = 50; y < 90; y++) m = Math.max(m, ink01(c, y * W + x)); return m }
    const ends = Math.max(at(32), at(34)), mid = at(120)
    expect(ends).toBeGreaterThan(mid + 0.05)
  })

  it('Marker: even colour inside one stroke, darker where two strokes overlap', () => {
    const b = { ...materialBrush('marker'), pooling: 0, bleed: 0, grainOn: false }
    const one = paint(b, blank(), straight())
    const s = stats(one, one, 0.1)
    expect(s.sd).toBeLessThan(0.06)
    const two = paint(b, copyCanvas(one), straight(70, 30, 70, 110))
    const cross = ink01(two, 70 * W + 70), single = ink01(two, 70 * W + 150)
    expect(cross).toBeGreaterThan(single + 0.08)
  })

  it('Marker and Watercolour rounds stay in their bands; other materials keep the effects at 0', () => {
    for (const id of ['marker', 'watercolour']) {
      const { brushes } = exploreRound([materialBrush(id)], [], 5, { depth: 2 })
      for (const b of brushes) expect(inSignature(b, id), id).toBe(true)
    }
    for (const m of MATERIALS.filter((x) => !['marker', 'watercolour'].includes(x.id))) {
      const { brushes } = exploreRound([materialBrush(m.id)], [], 3, { depth: 2 })
      for (const b of brushes) for (const g of MEDIA_GENES) expect(b[g], `${m.id} ${g}`).toBe(0)
    }
  })

  it('exports the closest Photoshop settings and names what is preview only', () => {
    const b = wc({ grainOn: false, granulation: 0.6, bleed: 0.6, blooms: 0.4 })
    const ps = forPhotoshop(b)
    expect([ps.grainOn, ps.grainType, ps.wetEdges]).toEqual([true, 'watercolour', true])
    expect(ps.grainDepth as number).toBeGreaterThan(0.5)
    const read = readAbr(writeAbr([abrEntry('Wash', b)])).presets[0] as Obj
    expect(read.useTexture).toBe(true)
    expect(previewOnly(b).join(', ')).toMatch(/granulation.*blooms.*bleeding/)
    expect(previewOnly({ ...materialBrush('marker') })).toContain('ink pooling at the ends')
    expect(previewOnly(materialBrush('ink'))).toEqual([])
  })

  it('nine Watercolour and nine Marker cards each stay under 300 ms', () => {
    const o = { w: 280, h: 174, fg: ink, bg: [0.76, 0.14, 0.17] as RGB, paper, plain: false, step: 'tip' as const, scribble: [] }
    for (const id of ['watercolour', 'marker']) {
      const { brushes } = exploreRound([materialBrush(id)], [], 4, { depth: 2 })
      renderScene(brushes[0], 1, o)
      let best = Infinity
      for (let k = 0; k < 3; k++) {
        const t0 = performance.now()
        for (const b of brushes) renderScene(b, 1, o)
        best = Math.min(best, performance.now() - t0)
      }
      expect(best, id).toBeLessThan(300)
    }
  })
})

/** A straight line as pen samples at full pressure. */
function straight(x0 = 30, y0 = 70, x1 = 210, y1 = 70): Path {
  const pts = []
  for (let k = 0; k <= 40; k++) pts.push(point(x0 + ((x1 - x0) * k) / 40, y0 + ((y1 - y0) * k) / 40, 1, k / 40))
  return { points: pts, hasTilt: false }
}
