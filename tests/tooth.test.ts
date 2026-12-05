// Spec 009: every mark has texture - dry media catch the paper tooth like real graphite, charcoal and chalk.
import { describe, expect, it } from 'vitest'
import { readAbr, writeAbr } from '../src/engine/abr'
import type { Brush } from '../src/engine/brush'
import { exploreRound } from '../src/engine/evolve'
import { abrEntry } from '../src/engine/export'
import { makeGrain } from '../src/engine/grain'
import { materialBrush, trueToTool } from '../src/engine/material'
import { type Path, point } from '../src/engine/path'
import type { RGB } from '../src/engine/raster'
import { planStroke } from '../src/engine/stroke'
import { previewScale, renderScene } from '../src/ui/scene'

const W = 280, H = 174
const ink: RGB = [0, 0, 0], white: RGB = [1, 1, 1]

/** A straight stroke across the card (coordinates 0..1), at one pressure or a pressure profile. */
const line = (p: number | ((u: number) => number), y = 0.5, a = 0.1, b = 0.9, dy = 0): Path => ({
  hasTilt: false,
  points: Array.from({ length: 41 }, (_, i) => point(a + ((b - a) * i) / 40, y + (dy * i) / 40, typeof p === 'number' ? p : p(i / 40), i / 40)),
})

/** How dark each pixel is (0 bare paper .. 1 black). */
function draw(b: Brush, paths: Path[]): Float32Array {
  const c = renderScene(b, 1, { w: W, h: H, fg: ink, bg: ink, paper: white, plain: true, step: 'tip', scribble: paths, scale: previewScale(b, H) })
  const v = new Float32Array(W * H)
  for (let i = 0; i < W * H; i++) v[i] = 1 - (c.rgb[i * 3] + c.rgb[i * 3 + 1] + c.rgb[i * 3 + 2]) / 3
  return v
}

type Metrics = { full: number; core: number; edge: number; twoTone: number; speck: number }

/** Measure a straight stroke at one pressure, in the middle 40 % of its length. */
function measure(b: Brush, p: number): Metrics {
  const v = draw(b, [line(p)])
  const x0 = Math.round(W * 0.3), x1 = Math.round(W * 0.7)
  let full = 0, y0 = H, y1 = 0
  for (let y = 0; y < H; y++) {
    let m = 0
    for (let x = x0; x < x1; x++) { m += v[y * W + x]; full = Math.max(full, v[y * W + x]) }
    if (m / (x1 - x0) > 0.02) { y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  }
  const yc = (y0 + y1) / 2, half = Math.max(1, (y1 - y0) / 2)
  let core = 0, nc = 0, edge = 0, ne = 0, two = 0, cov = 0
  const runs: number[] = []
  for (let y = Math.round(yc - half); y <= Math.round(yc + half); y++) {
    const r = Math.abs(y - yc) / half
    let run = 0
    for (let x = x0; x < x1; x++) {
      const t = v[y * W + x] / Math.max(1e-3, full)
      if (r < 0.5) {
        core += t; nc++
        if (t < 0.5) run++
        else if (run) { runs.push(run); run = 0 }
      } else { edge += t; ne++ }
      if (r < 0.75 && t > 0.05) { cov++; if (t > 0.8 || t < 0.2) two++ }
    }
  }
  runs.sort((a, c) => a - c)
  return { full, core: core / nc, edge: edge / ne, twoTone: two / Math.max(1, cov), speck: (runs[runs.length >> 1] ?? 0) / (2 * half) }
}

/** Correlation of two crossing strokes where they overlap: high when both skip the same paper pits. */
function sharedPits(b: Brush): number {
  const a = draw(b, [line(0.35, 0.45)]), c = draw(b, [line(0.35, 0.55, 0.15, 0.85, -0.1)])
  let sa = 0, sc = 0, saa = 0, scc = 0, sac = 0, k = 0
  for (let i = 0; i < W * H; i++) if (a[i] > 0.05 && c[i] > 0.05) { sa += a[i]; sc += c[i]; saa += a[i] ** 2; scc += c[i] ** 2; sac += a[i] * c[i]; k++ }
  const cov = sac / k - (sa / k) * (sc / k)
  return cov / Math.sqrt((saa / k - (sa / k) ** 2) * (scc / k - (sc / k) ** 2))
}

describe('pencil catches the paper tooth like real graphite', () => {
  const pencil = materialBrush('pencil')
  const light = measure(pencil, 0.3), mid = measure(pencil, 0.6), heavy = measure(pencil, 1)

  it('leaves fine specks, far smaller than the stroke is wide', () => {
    expect(light.speck).toBeGreaterThan(0)
    expect(light.speck).toBeLessThanOrEqual(0.25)
    expect(mid.speck).toBeLessThanOrEqual(0.25)
  })
  it('is two-tone: graphite or bare paper, not mushy grey', () => {
    expect(mid.twoTone).toBeGreaterThanOrEqual(0.6)
  })
  it('fills more of the tooth the harder you press', () => {
    expect(heavy.core).toBeGreaterThanOrEqual(light.core * 1.5)
    expect(mid.core).toBeGreaterThan(light.core)
    expect(light.core).toBeGreaterThan(0.1) // a light touch still marks the tops of the tooth
  })
  it('breaks up more at the edges than in the core', () => {
    for (const m of [light, mid, heavy]) expect(m.edge).toBeLessThan(m.core)
  })
  it('keeps the tooth on the paper: crossing strokes skip the same pits', () => {
    expect(sharedPits(pencil)).toBeGreaterThan(0.5)
  })
  it('tapers and fades where the pencil lifts', () => {
    const b = { ...pencil }
    const v = draw(b, [line((u) => Math.max(0.05, Math.sin(Math.PI * u) ** 0.7))])
    const band = (xa: number, xb: number) => {
      let s = 0
      for (let y = 0; y < H; y++) for (let x = Math.round(W * xa); x < Math.round(W * xb); x++) s += v[y * W + x]
      return s
    }
    expect(band(0.1, 0.16)).toBeLessThan(band(0.47, 0.53) * 0.6)
    expect(band(0.84, 0.9)).toBeLessThan(band(0.47, 0.53) * 0.6)
  })
  it('hard grades are finer and lighter than soft ones', () => {
    const h4 = trueToTool('pencil', 0), b8 = trueToTool('pencil', 1)
    expect(h4.grainScale as number).toBeLessThan(b8.grainScale as number)
    const a = measure(h4, 0.6), c = measure(b8, 0.6)
    expect(a.full).toBeLessThan(c.full)
    expect(a.core).toBeLessThan(c.core)
  })
})

describe('charcoal and chalk catch the tooth their own way', () => {
  for (const id of ['charcoal', 'chalk']) {
    it(`${id}: fine broken grain, rougher at the edges`, () => {
      const b = materialBrush(id)
      for (const p of [0.6, 1]) {
        const m = measure(b, p)
        expect(m.speck, `${id} at ${p}`).toBeLessThanOrEqual(0.25)
        expect(m.edge, `${id} at ${p}`).toBeLessThan(m.core)
      }
      expect(measure(b, 1).core).toBeGreaterThan(measure(b, 0.3).core * 1.5)
    })
  }
  it('chalk skips the dips even at full pressure', () => {
    expect(measure(materialBrush('chalk'), 1).core).toBeLessThan(0.85)
  })
})

describe('paper tooth textures', () => {
  it('spread their heights evenly, so pressure fills the tooth evenly on every paper', () => {
    for (const type of ['tooth', 'coldtooth', 'laidtooth', 'roughtooth']) {
      const d = makeGrain({ type, seed: 3 }).data
      const bins = [0, 0, 0, 0]
      for (const v of d) bins[Math.min(3, Math.floor(v * 4))]++
      for (const c of bins) expect(c / d.length, type).toBeCloseTo(0.25, 2)
    }
  })
})

describe('the paper response exports to Photoshop', () => {
  it('writes texture each tip, Height mode and the minimum flow', () => {
    const read = readAbr(writeAbr([abrEntry('Pencil', materialBrush('pencil'))]))
    const p = read.presets[0] as Record<string, unknown>
    expect(p.useTexture).toBe(true)
    expect(p.TxtC).toBe(true)
    expect(p.textureBlendMode).toBe('Hght')
    expect(p.textureDepth).toBe(100)
    const flow = p.prVr as Record<string, unknown>
    expect(flow["Mnm "]).toBe(50)
  })
  it('plans the minimum flow the export promises: a light touch keeps that share of the flow', () => {
    const b = { ...materialBrush('pencil'), flowJitter: 0 }
    const dabs = planStroke(b, line(0.0001), 1)
    for (const d of dabs) expect(d.flow).toBeCloseTo((b.flow as number) * (b.minFlow as number), 2)
  })
})

describe('rounds stay fast (G3)', () => {
  for (const id of ['pencil', 'charcoal', 'chalk']) {
    it(`nine ${id} cards stay under 300 ms`, () => {
      const { brushes } = exploreRound([materialBrush(id)], [], 4, { depth: 2 })
      const o = { w: 280, h: 174, fg: ink, bg: [0.8, 0.3, 0.2] as RGB, paper: white, plain: false, step: 'tip' as const, scribble: [] }
      renderScene(brushes[0], 1, o) // warm up tips and grain
      let best = Infinity
      for (let k = 0; k < 3; k++) {
        const t0 = performance.now()
        for (const b of brushes) renderScene(b, 1, o)
        best = Math.min(best, performance.now() - t0)
      }
      expect(best).toBeLessThan(300)
    })
  }
})
