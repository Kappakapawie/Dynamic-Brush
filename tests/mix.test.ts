import { describe, expect, it } from 'vitest'
import { describe as label, MIX_MODES, REAL_GRAINS, type Brush } from '../src/engine/brush'
import { breed, exploreRound } from '../src/engine/evolve'
import { grainPattern } from '../src/engine/export'
import { grainRecipe, makeGrain, type MixRecipe } from '../src/engine/grain'
import type { Mask } from '../src/engine/mask'
import { MATERIALS, materialBrush, ownTextures } from '../src/engine/material'
import { makeCanvas, type RGB, renderStroke } from '../src/engine/raster'
import { defaultPath } from '../src/engine/path'
import { planStroke } from '../src/engine/stroke'
import { renderScene } from '../src/ui/scene'

const mix = (o: Partial<MixRecipe> = {}): MixRecipe => ({ type: 'stars', seed: 5, mode: 'multiply', invert: false, amount: 0.6, scale: 1, ...o })
const tile = (m?: MixRecipe, type = 'bark') => makeGrain({ type, seed: 3, mix: m })
const diff = (a: Mask, b: Mask) => { let d = 0; for (let i = 0; i < a.data.length; i++) d += Math.abs(a.data[i] - b.data[(Math.floor(i / a.w) % b.h) * b.w + (i % a.w) % b.w]); return d / a.data.length }

describe('texture mixing (spec 008 part B)', () => {
  it('mixing off, or a brush saved without the settings, paints exactly as before', () => {
    const b = { ...materialBrush('texture'), mixOn: false, mixType: 'stars' }
    const old = { ...b } as Record<string, unknown>
    for (const k of ['mixOn', 'mixType', 'mixSeed', 'mixMode', 'mixInvert', 'mixAmount', 'mixScale']) delete old[k]
    const paint = (x: Brush) => { const c = makeCanvas(200, 120, [1, 1, 1]); const p = defaultPath(200, 120); renderStroke(c, x, planStroke(x, p, 3, 1), { fg: [0, 0, 0] as RGB, bg: [0, 0, 0] as RGB, scale: 1 }); return Array.from(c.rgb) }
    expect(paint(old as Brush)).toEqual(paint(b))
    expect(grainRecipe({ ...b, mixOn: true, mixAmount: 0 }).mix).toBeUndefined()
  })

  it('every mode at every size tiles seamlessly and differs from both of its textures', () => {
    for (const mode of MIX_MODES) for (const scale of [0.5, 1, 2, 3, 4]) {
      const m = tile(mix({ mode, scale })), N = m.w
      expect(N, `${mode} ${scale}`).toBe(128 * Math.max(1, scale))
      const at = (x: number, y: number) => m.data[((y + N) % N) * N + ((x + N) % N)]
      // the wrap seam is no bigger jump than one inside the tile (as for single textures)
      const col = (x: number) => { let d = 0; for (let y = 0; y < N; y++) d += Math.abs(at(x, y) - at(x + 1, y)); return d }
      const row = (y: number) => { let d = 0; for (let x = 0; x < N; x++) d += Math.abs(at(x, y) - at(x, y + 1)); return d }
      let maxH = 0, maxV = 0
      for (let k = 0; k < N - 1; k++) { maxH = Math.max(maxH, col(k)); maxV = Math.max(maxV, row(k)) }
      expect(col(N - 1), `${mode} ${scale} left/right`).toBeLessThanOrEqual(maxH * 1.1 + 1)
      expect(row(N - 1), `${mode} ${scale} top/bottom`).toBeLessThanOrEqual(maxV * 1.1 + 1)
      expect(diff(m, tile()), `${mode} ${scale} vs first`).toBeGreaterThan(0.02)
      expect(diff(m, tile(undefined, 'stars')), `${mode} ${scale} vs second`).toBeGreaterThan(0.02)
    }
  })

  it('"inside" puts the second texture in the first one\'s high parts (low parts when inverted)', () => {
    const a = tile()
    for (const invert of [false, true]) {
      const m = tile(mix({ mode: 'inside', amount: 1, invert, type: 'gravel' }))
      let hi = 0, lo = 0, nh = 0, nl = 0
      for (let i = 0; i < a.data.length; i++) {
        const d = Math.abs(m.data[i] - a.data[i])
        if (a.data[i] > 0.75) { hi += d; nh++ } else if (a.data[i] < 0.25) { lo += d; nl++ }
      }
      if (invert) expect(lo / nl).toBeGreaterThan(hi / nh)
      else expect(hi / nh).toBeGreaterThan(lo / nl)
    }
  })

  it('a collage pastes cut pieces: whole areas show the second texture untouched by the first', () => {
    const m = tile(mix({ mode: 'collage', type: 'brick', amount: 0.8 }))
    expect(diff(m, tile())).toBeGreaterThan(0.1)
    expect(label({ ...materialBrush('texture'), mixOn: true, mixType: 'stars', mixMode: 'collage' })).toMatch(/tree bark collage with stars texture/)
    expect(label({ ...materialBrush('texture'), mixOn: true, mixType: 'lichen', mixMode: 'inside' })).toMatch(/lichen in tree bark/)
  })

  it('the exported Photoshop pattern is the merged tile', () => {
    const b = { ...materialBrush('texture'), mixOn: true, mixType: 'brick', mixMode: 'collage', mixScale: 2 }
    const p = grainPattern(b), m = makeGrain(grainRecipe(b))
    expect([p.w, p.h]).toEqual([m.w, m.h])
    for (let i = 0; i < m.data.length; i += 97) expect(Math.abs(p.bytes[i] / 255 - m.data[i])).toBeLessThan(0.01)
  })

  it('left cards only mix the tool\'s own (Texture: real) textures; hot fantasy cards mix; crossing mixes', () => {
    let mixedRight = 0
    for (const m of MATERIALS.filter((x) => x.textures || x.id === 'texture')) {
      let cur: Brush = materialBrush(m.id)
      for (let d = 0; d < 20; d++) {
        const { brushes } = exploreRound([cur], [], 300 + d, { depth: 8 + d })
        for (const i of [3, 6]) {
          const b = brushes[i]
          if (!b.mixOn || !b.grainOn) continue
          const ok = m.id === 'texture' ? REAL_GRAINS : ownTextures(b)!
          expect(ok, `${m.id} round ${d}`).toContain(b.mixType)
        }
        mixedRight += [2, 5, 8].filter((i) => brushes[i].mixOn && brushes[i].grainOn).length
        cur = brushes[[2, 5, 8, 3][d % 4]]
      }
    }
    expect(mixedRight).toBeGreaterThan(60)
    const a = { ...materialBrush('texture'), grainType: 'brick' }, b = { ...materialBrush('texture'), grainType: 'galaxy' }
    const kids = breed([a, b], { step: ['grain'] }, 9)
    expect(kids.slice(1).some((k) => k.mixOn && [k.grainType, k.mixType].sort().join() === 'brick,galaxy')).toBe(true)
  })

  it('mixed tiles build fast and nine mixed cards stay under 300 ms', () => {
    for (const mode of MIX_MODES) {
      let best = Infinity
      for (let k = 0; k < 3; k++) { const t0 = performance.now(); makeGrain({ type: 'bark', seed: 50 + k, mix: mix({ mode, scale: 2, seed: 9 + k }) }); best = Math.min(best, performance.now() - t0) }
      expect(best, mode).toBeLessThan(60)
    }
    const o = { w: 280, h: 174, fg: [0.1, 0.1, 0.1] as RGB, bg: [0.7, 0.2, 0.2] as RGB, paper: [0.96, 0.94, 0.9] as RGB, plain: false, step: 'tip' as const, scribble: [] }
    const cards = MIX_MODES.map((mixMode, k) => ({ ...materialBrush('texture'), mixOn: true, mixType: 'stars', mixMode, mixScale: 1 + (k % 3), mixSeed: k }))
    for (const b of cards) renderScene(b, 1, o)
    let best = Infinity
    for (let k = 0; k < 3; k++) { const t0 = performance.now(); for (const b of [...cards, ...cards.slice(0, 3)]) renderScene(b, 1, o); best = Math.min(best, performance.now() - t0) }
    expect(best).toBeLessThan(300)
  })
})
