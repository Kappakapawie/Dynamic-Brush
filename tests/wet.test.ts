import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { mixerSettings, readAbr, writeAbr } from '../src/engine/abr'
import { abrEntry } from '../src/engine/export'
import { become, materialBrush } from '../src/engine/material'
import { defaultPath } from '../src/engine/path'
import { type Canvas, copyCanvas, fillRect, makeCanvas, type RGB, renderStroke, StrokeBuffer } from '../src/engine/raster'
import { planStroke } from '../src/engine/stroke'
import { exploreRound } from '../src/engine/evolve'
import { renderScene } from '../src/ui/scene'

type Obj = Record<string, unknown>
const W = 240, H = 140
const teal: RGB = [0.06, 0.55, 0.55], red: RGB = [0.76, 0.14, 0.17], paper: RGB = [0.94, 0.91, 0.85]
const oil = (wetness: number) => ({ ...materialBrush('oil'), wetness, colorOn: false })

const before = makeCanvas(W, H, paper)
fillRect(before, W * 0.3, 0, W * 0.42, H, red, 1)
/** Paper with a wet red stripe, and one teal stroke from left to right across it. */
function paint(b: ReturnType<typeof oil>): Canvas {
  const c = copyCanvas(before)
  const scale = (H * 0.22) / 34
  renderStroke(c, b, planStroke(b, defaultPath(W, H), 3, scale), { fg: teal, bg: red, scale, paper })
  return c
}
const changed = (c: Canvas, j: number) => Math.abs(c.rgb[j] - before.rgb[j]) + Math.abs(c.rgb[j + 1] - before.rgb[j + 1]) + Math.abs(c.rgb[j + 2] - before.rgb[j + 2])
/**
 * Mean redness (R - G) in a column band, over the pixels the stroke changed by more than
 * `min`, or over the footprint of another painting (`on`), so wet and dry compare the same pixels.
 */
function redness(c: Canvas, x0: number, x1: number, min = 0.15, on?: Canvas): number {
  let sum = 0, k = 0
  for (let y = 0; y < H; y++) for (let x = Math.round(W * x0); x < W * x1; x++) {
    const j = (y * W + x) * 3
    if (changed(on ?? c, j) < min) continue
    sum += c.rgb[j] - c.rgb[j + 1]; k++
  }
  return k ? sum / k : 0
}

describe('wet mixing (spec 005)', () => {
  it('wetness 0 paints exactly as before: seeing the paint underneath changes nothing', () => {
    const b = oil(0)
    const scale = 2
    const dabs = planStroke(b, defaultPath(W, H), 3, scale)
    const base = makeCanvas(W, H, paper)
    fillRect(base, W * 0.3, 0, W * 0.42, H, red, 1)
    const a = copyCanvas(base), c = copyCanvas(base)
    const s1 = new StrokeBuffer(W, H, b, { fg: teal, bg: red, scale }); s1.add(dabs); s1.compositeOnto(a)
    const s2 = new StrokeBuffer(W, H, b, { fg: teal, bg: red, scale, under: base }); s2.add(dabs); s2.compositeOnto(c)
    expect(Array.from(c.rgb)).toEqual(Array.from(a.rgb))
    const { wetness: _, ...old } = b // a brush saved before wetness existed
    const d = copyCanvas(base)
    const s3 = new StrokeBuffer(W, H, old as typeof b, { fg: teal, bg: red, scale, under: base }); s3.add(dabs); s3.compositeOnto(d)
    expect(Array.from(d.rgb)).toEqual(Array.from(a.rgb))
  })

  it('the wetter the paint, the more red it picks up and carries past the stripe', () => {
    const after = [0, 0.35, 0.7, 1].map((w) => redness(paint(oil(w)), 0.44, 0.6))
    for (let k = 1; k < after.length; k++) expect(after[k], `wetness step ${k}`).toBeGreaterThan(after[k - 1] + 0.02)
    expect(after[0]).toBeLessThan(0) // dry: plain teal (more green than red)
  })

  it('bare paper is dry: before the stripe, wet paint stays the brush colour', () => {
    const c = paint(oil(1)), d = paint(oil(0))
    // the solid core of the dry stroke (soft wet edges let the cream paper through, which is fine)
    expect(Math.abs(redness(c, 0.05, 0.25, 1, d) - redness(d, 0.05, 0.25, 1))).toBeLessThan(0.03)
  })

  it('dry paint covers the stripe; very wet paint leaves a mix of both colours', () => {
    const dry = paint(oil(0))
    expect(redness(dry, 0.32, 0.4)).toBeLessThan(0.05)
    // teal and red are opposites: their mix is a dull grey-brown, clearly redder than the dry teal
    expect(redness(paint(oil(1)), 0.32, 0.4, 0.15, dry)).toBeGreaterThan(redness(dry, 0.32, 0.4) + 0.15)
  })

  it('exports wet brushes as Photoshop Mixer Brushes along Photoshop\'s own combinations', () => {
    expect(mixerSettings(0)).toEqual({ wet: 0, load: 50, mix: 0 })
    expect(mixerSettings(0.35)).toEqual({ wet: 10, load: 50, mix: 50 })
    expect(mixerSettings(0.7)).toEqual({ wet: 50, load: 50, mix: 50 })
    expect(mixerSettings(1)).toEqual({ wet: 100, load: 50, mix: 100 })
    const read = readAbr(writeAbr([abrEntry('Oil', oil(0.7)), abrEntry('Ink', materialBrush('ink'))]))
    const wet = read.presets[0].toolOptions as Obj, dry = read.presets[1].toolOptions as Obj
    expect(wet._class).toBe('MixB')
    expect([wet.wetness, wet.dryness, wet.mix, wet.autoFill, wet.autoClean]).toEqual([50, 50, 50, true, true])
    expect(dry._class).toBe('PbTl')
    expect(dry.wetness).toBeUndefined()
  })

  it('writes the same Mixer Brush keys, in the same order, as the preset saved from Photoshop', () => {
    const ref = readAbr(new Uint8Array(readFileSync('tests/fixtures/WetMixerBrush.abr'))).presets[0].toolOptions as Obj
    const ours = readAbr(writeAbr([abrEntry('Oil', oil(0.7))])).presets[0].toolOptions as Obj
    expect(Object.keys(ours)).toEqual(Object.keys(ref))
    expect([ref.wetness, ref.dryness, ref.mix]).toEqual([50, 50, 50])
  })

  it('Become Oil keeps the bred texture and makes the brush wet; becoming Ink dries it', () => {
    const textured = { ...materialBrush('gouache'), grainType: 'burlap' }
    const o = become(textured, 'oil')
    expect(o.grainType).toBe('burlap')
    expect(o.wetness as number).toBeGreaterThanOrEqual(0.35)
    expect(become(o, 'ink').wetness).toBe(0)
  })

  it('nine Oil cards stay under 300 ms', () => {
    const { brushes } = exploreRound([materialBrush('oil')], [], 4, { depth: 2 })
    const o = { w: 280, h: 174, fg: teal, bg: red, paper, plain: false, step: 'tip' as const, scribble: [] }
    renderScene(brushes[0], 1, o) // warm up tips and grain
    let best = Infinity
    for (let k = 0; k < 3; k++) {
      const t0 = performance.now()
      for (const b of brushes) renderScene(b, 1, o)
      best = Math.min(best, performance.now() - t0)
    }
    expect(best).toBeLessThan(300)
  })
})
