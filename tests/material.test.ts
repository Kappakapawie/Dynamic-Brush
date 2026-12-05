import { describe, expect, it } from 'vitest'
import { GENES, GRAIN_TYPES } from '../src/engine/brush'
import { breed, exploreRound } from '../src/engine/evolve'
import { anchor, become, inSignature, MATERIALS, materialBrush, materialOf } from '../src/engine/material'

const ASPECT_IDS = ['shape', 'texture', 'motion', 'colour', 'flow', 'spread', 'jitter']
const PUSHES = [['rougher'], ['softer', 'wetter'], ['scattered', 'livelier'], ['broken', 'coarser'], ['harder', 'drier']]

describe('materials keep their identity (spec 004)', () => {
  it('every starting brush lies inside its own signature, and Texture is one material', () => {
    for (const m of MATERIALS) expect(inSignature(materialBrush(m.id)), m.id).toBe(true)
    expect(MATERIALS.map((m) => m.id)).toEqual(['ink', 'pencil', 'charcoal', 'chalk', 'drybrush', 'gouache', 'watercolour', 'marker', 'spray', 'oil', 'texture'])
  })

  it('30 rounds of exploring never leave the signature (wild, fantasy, pushes, Work on, fine)', () => {
    for (const m of MATERIALS) {
      let cur = materialBrush(m.id)
      for (let round = 0; round < 30; round++) {
        const opts = { depth: round, nudge: round % 3 === 0 ? PUSHES[round % PUSHES.length] : undefined, work: round % 4 === 1 ? [ASPECT_IDS[round % ASPECT_IDS.length]] : undefined }
        const { brushes } = round % 5 === 4
          ? { brushes: breed([cur], { step: ['tip', 'grain', 'flow'], explore: true }, round) }
          : exploreRound([cur], [], 1000 + round, opts)
        for (const b of brushes) expect(inSignature(b, m.id), `${m.id} round ${round}`).toBe(true)
        cur = brushes[1 + (round % 8)]
      }
    }
  })

  it('anchor only touches signature settings', () => {
    const wild = { ...materialBrush('texture'), tipForm: 'bristly', tipHardness: 0.1, scatter: 2.5, hueJitter: 0.3, material: 'ink' }
    const before = { ...wild }
    anchor(wild)
    expect(wild.tipForm).toBe('round')
    expect(wild.tipHardness).toBeGreaterThanOrEqual(0.85)
    expect(wild.scatter).toBeLessThanOrEqual(0.1)
    expect(wild.hueJitter).toBe(before.hueJitter) // colour is free for ink
    expect(wild.grainType).toBe(before.grainType)
  })

  it('Become keeps what you bred and takes the new signature', () => {
    const ink = { ...materialBrush('ink'), grainOn: true, grainType: 'marble', grainDepth: 0.4, hueJitter: 0.1, colorOn: true }
    const charcoal = become(ink, 'charcoal')
    expect(charcoal.material).toBe('charcoal')
    expect(inSignature(charcoal)).toBe(true)
    expect(charcoal.grainType).toBe('marble')
    expect(charcoal.hueJitter).toBe(0.1)
    expect(['grainy', 'torn']).toContain(charcoal.tipForm)
  })

  it('old saved brushes get a material; old start ids open inside Texture', () => {
    const old = { ...materialBrush('watercolour') }
    delete old.material
    expect(materialOf(old)).toBe('watercolour')
    expect(materialBrush('bark').material).toBe('texture')
    expect(materialBrush('bark').grainType).toBe('bark')
  })

  it('Texture rounds show many different textures', () => {
    let cur = materialBrush('texture')
    const seen = new Set<string>()
    for (let round = 0; round < 3; round++) {
      const { brushes } = exploreRound([cur], [], 50 + round, { depth: round })
      for (const b of brushes) seen.add(b.grainType as string)
      cur = brushes[4]
    }
    expect(seen.size).toBeGreaterThanOrEqual(8)
    expect(GRAIN_TYPES.length).toBe(70)
  })

  it('signatures only name real settings', () => {
    const ids = new Set(GENES.map((g) => g.id))
    for (const m of MATERIALS) for (const id of Object.keys(m.signature)) expect(ids.has(id), `${m.id}.${id}`).toBe(true)
  })
})

describe('textures run from the tool\'s own (left) to others (right)', () => {
  it('realistic cards use the material\'s own textures; fantasy cards explore others', () => {
    let foreignRight = 0, right = 0
    for (const m of MATERIALS.filter((x) => x.textures)) {
      for (const seed of [1, 2, 3, 4]) for (const depth of [1, 8]) {
        const { brushes } = exploreRound([materialBrush(m.id)], [], seed, { depth })
        for (const k of [3, 6]) if (brushes[k].grainOn) expect(m.textures, `${m.id} left card`).toContain(brushes[k].grainType)
        for (const k of [2, 5, 8]) if (brushes[k].grainOn) { right++; if (!m.textures!.includes(brushes[k].grainType as string)) foreignRight++ }
      }
    }
    expect(foreignRight / right).toBeGreaterThan(0.3)
  })
})
