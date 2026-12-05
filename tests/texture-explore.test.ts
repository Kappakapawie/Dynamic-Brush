import { describe, expect, it } from 'vitest'
import { FANCY_GRAINS, GRAIN_TYPES, REAL_GRAINS } from '../src/engine/brush'
import { breed, exploreRound } from '../src/engine/evolve'
import { makeGrain } from '../src/engine/grain'
import { materialBrush } from '../src/engine/material'
import { SCANS } from '../src/engine/scans'
import type { Brush } from '../src/engine/brush'

const LEFT = [3, 6], RIGHT = [2, 5, 8]

describe('textures: real on the left, unreal on the right, always new (spec 008 part A)', () => {
  it('the Texture material: left cards always real, right cards always unreal, over 10 rounds', () => {
    let cur = materialBrush('texture')
    for (let d = 0; d < 10; d++) {
      const { brushes } = exploreRound([cur], [], 100 + d, { depth: d })
      for (const i of LEFT) expect(REAL_GRAINS, `round ${d} #${i}`).toContain(brushes[i].grainType)
      for (const i of RIGHT) expect(FANCY_GRAINS, `round ${d} #${i}`).toContain(brushes[i].grainType)
      cur = brushes[[2, 5, 8, 3, 1][d % 5]]
    }
  })

  it('every card shows a new texture: none repeats the picked one (but the close card and "Your texture"), no two share', () => {
    for (const id of ['texture', 'pencil', 'oil', 'ink']) {
      let cur: Brush = materialBrush(id)
      for (let d = 0; d < 6; d++) {
        const { brushes, tags } = exploreRound([cur], [], 7 + d, { depth: d * 2 })
        const others = brushes.slice(1).filter((_, k) => tags[k + 1] !== 'A little different' && !tags[k + 1]?.startsWith('Your texture'))
        for (const b of others) if (b.grainOn) expect(b.grainType, `${id} round ${d}`).not.toBe(cur.grainType)
        if (id === 'texture') expect(new Set(others.map((b) => b.grainType)).size, `round ${d}`).toBe(others.length)
        cur = brushes[RIGHT[d % 3]]
      }
    }
  })

  it('the texture stays when Texture is kept, and in Fine-tune', () => {
    const b = materialBrush('texture')
    for (const x of exploreRound([b], ['texture'], 3, { depth: 5 }).brushes) expect(x.grainType).toBe(b.grainType)
    for (const x of breed([b], { step: ['tip', 'grain', 'colour'], fine: true }, 4)) expect(x.grainType).toBe(b.grainType)
  })

  it('realistic textures are real photo scans, unreal ones stay generated', () => {
    const scanned = Object.keys(SCANS)
    expect(scanned.length).toBeGreaterThanOrEqual(40)
    for (const t of scanned) { expect(GRAIN_TYPES).toContain(t); expect(REAL_GRAINS).toContain(t) }
    for (const t of FANCY_GRAINS) expect(scanned).not.toContain(t)
    // a variation turns or shifts the scan: different pixels, same texture
    const a = makeGrain({ type: 'brick', seed: 1 }), c = makeGrain({ type: 'brick', seed: 2 })
    let d = 0
    for (let i = 0; i < a.data.length; i++) d += Math.abs(a.data[i] - c.data[i])
    expect(d / a.data.length).toBeGreaterThan(0.05)
  })
})
