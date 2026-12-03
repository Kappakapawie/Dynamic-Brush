import { describe, expect, it } from 'vitest'
import { GENES, genesOf, materialBrush, type StepId, STEPS } from '../src/engine/brush'
import { ALL_STEPS, ASPECTS, breed, distance, exploreRound, firstGeneration, MIN_INK, nudgesFor, stepsToVary } from '../src/engine/evolve'
import { renderScene } from '../src/ui/scene'

const parent = materialBrush('charcoal')

describe('breed', () => {
  it('returns the parent first and eight children', () => {
    const kids = breed([parent], { step: 'tip' }, 1)
    expect(kids).toHaveLength(9)
    expect(kids[0]).toEqual(parent)
    for (const k of kids.slice(1)) expect(k).not.toEqual(parent)
  })

  it('only changes genes of the current step (Motion may also move a partner setting)', () => {
    const partners = new Set(['roundness', 'minRoundness', 'scatter', 'minDiameter'])
    for (const { id } of STEPS) {
      const own = new Set(genesOf(id as StepId).map((g) => g.id))
      for (const k of breed([parent], { step: id as StepId, explore: true }, 5))
        for (const g of GENES) if (!own.has(g.id) && !(id === 'motion' && partners.has(g.id))) expect(k[g.id]).toEqual(parent[g.id])
    }
  })

  it('never changes locked genes', () => {
    const locks = new Set(['tipRoughness', 'tipForm', 'angle'])
    for (const k of breed([parent], { step: 'tip', explore: true, locks }, 9))
      for (const id of locks) expect(k[id]).toEqual(parent[id])
  })

  it('keeps every value inside its range', () => {
    let gen = [parent]
    for (let round = 0; round < 20; round++) {
      const step = STEPS[round % STEPS.length].id
      gen = breed([gen[1 + (round % 8)] ?? gen[0]], { step: round % 2 ? step : ALL_STEPS, explore: round % 3 === 0 }, round)
      for (const k of gen)
        for (const g of GENES) {
          if (g.kind === 'enum') expect(g.options).toContain(k[g.id])
          else if (g.kind === 'bool') expect(typeof k[g.id]).toBe('boolean')
          else {
            expect(k[g.id]).toBeGreaterThanOrEqual(g.min!)
            expect(k[g.id]).toBeLessThanOrEqual(g.max!)
          }
        }
    }
  })

  it('crossed children take each gene from one of the parents (before mutation)', () => {
    const other = materialBrush('ink')
    const kids = breed([parent, other], { step: 'tip', fine: true }, 3)
    const ids = genesOf('tip').map((g) => g.id)
    const fromOther = kids.slice(1).some((k) => ids.some((id) => k[id] === other[id] && other[id] !== parent[id]))
    expect(fromOther).toBe(true)
  })

  it('a nudge pushes all children in its direction', () => {
    const base = { ...parent, tipRoughness: 0.2 }
    const kids = breed([base], { step: 'tip', fine: true, nudge: 'rougher', locks: new Set() }, 2)
    const avg = kids.slice(1).reduce((a, k) => a + (k.tipRoughness as number), 0) / 8
    expect(avg).toBeGreaterThan(0.25)
  })

  it('is deterministic for a seed', () => {
    expect(breed([parent], { step: 'grain' }, 4)).toEqual(breed([parent], { step: 'grain' }, 4))
  })
})

describe('exploring', () => {
  const spread = (kids: ReturnType<typeof breed>, steps = ALL_STEPS) => {
    const genes = steps.flatMap((st) => genesOf(st))
    let d = 0
    for (const k of kids.slice(1)) d += distance(k, kids[0], genes)
    return d / (kids.length - 1)
  }

  it('keeps the nine varied round after round (no narrowing)', () => {
    let gen = firstGeneration(parent, 1)
    const first = spread(gen)
    for (let round = 0; round < 8; round++) gen = breed([gen[1]], { step: ALL_STEPS }, 100 + round)
    expect(spread(gen)).toBeGreaterThan(first * 0.6)
  })

  it('varies every part of the brush, not one step', () => {
    const kids = firstGeneration(parent, 2)
    for (const st of ALL_STEPS) {
      const genes = genesOf(st)
      expect(kids.slice(1).some((k) => distance(k, parent, genes) > 0)).toBe(true)
    }
  })

  it('fine-tune stays much closer than exploring', () => {
    expect(spread(breed([parent], { step: ALL_STEPS, fine: true }, 3))).toBeLessThan(spread(breed([parent], { step: ALL_STEPS }, 3)) * 0.5)
  })

  it('kept parts stay exactly as they are', () => {
    const steps = stepsToVary(['shape', 'colour'])
    expect(steps).not.toContain('tip')
    expect(steps).not.toContain('colour')
    for (const k of breed([parent], { step: steps, explore: true }, 4))
      for (const g of [...genesOf('tip'), ...genesOf('colour')]) if (!g.fixed) expect(k[g.id]).toEqual(parent[g.id])
  })

  it('picks the cards that look most different when given a look', () => {
    const genes = genesOf('tip').filter((g) => g.kind === 'num')
    const look = (b: typeof parent) => genes.map((g) => b[g.id] as number)
    const closest = (kids: ReturnType<typeof breed>) => {
      let m = Infinity
      for (let i = 1; i < kids.length; i++)
        for (let j = 0; j < i; j++) m = Math.min(m, look(kids[i]).reduce((a, v, k) => a + Math.abs(v - look(kids[j])[k]), 0))
      return m
    }
    let withLook = 0, without = 0
    for (let sd = 0; sd < 10; sd++) {
      withLook += closest(breed([parent], { step: 'tip', look }, sd))
      without += closest(breed([parent], { step: 'tip' }, sd))
    }
    expect(withLook).toBeGreaterThan(without)
  })
})

describe('Explore rounds (one part changes per card)', () => {
  const steps = (id: string) => ASPECTS.find((a) => a.id === id)!.steps
  it('tags every card and changes only the tagged part', () => {
    const { brushes, tags } = exploreRound([parent], [], 7)
    expect(brushes).toHaveLength(9)
    expect(tags[0]).toBeNull()
    expect(tags).toContain('texture')
    expect(tags).toContain('shape')
    expect(tags).toContain('wild')
    brushes.forEach((b, i) => {
      const t = tags[i]
      if (!t || t === 'close' || t === 'wild') return
      const own = new Set(steps(t))
      for (const st of ALL_STEPS) if (!own.has(st)) for (const g of genesOf(st)) if (g.id !== 'colorOn') expect(b[g.id]).toEqual(parent[g.id])
      expect(distance(b, parent, steps(t).flatMap((st) => genesOf(st)))).toBeGreaterThan(0)
    })
  })
  it('never offers a part the user keeps', () => {
    const { brushes, tags } = exploreRound([parent], ['shape', 'texture'], 8)
    expect(tags).not.toContain('shape')
    expect(tags).not.toContain('texture')
    for (const b of brushes) for (const g of [...genesOf('tip'), ...genesOf('grain'), ...genesOf('breakup')]) if (!g.fixed) expect(b[g.id]).toEqual(parent[g.id])
  })
})

describe('nudges', () => {
  it('offers only nudges that touch the steps being varied', () => {
    expect(nudgesFor('colour').map((x) => x.id)).toContain('livelier')
    expect(nudgesFor('tip').map((x) => x.id)).not.toContain('livelier')
    expect(nudgesFor(ALL_STEPS).length).toBeGreaterThan(10)
  })
})

describe('faint brushes', () => {
  // a brush that drifted to almost no paint while exploring from Crosshatch (seen by the user)
  const faint = {
    ...materialBrush('crosshatch'), tipForm: 'splotch', grainType: 'burlap', grainScale: 0.25, grainInvert: true, grainDepth: 0.9,
    dualForm: 'round', dualMode: 'linearBurn', dualSize: 1.76, dualScatter: 1.08, dualCount: 4, spacing: 0.02, minDiameter: 0.13,
    scatter: 2.66, bothAxes: true, count: 3, countJitter: 1, roundControl: 'fade', opacityControl: 'tilt', fadeSteps: 134,
    buildUp: true, colorOn: true, purity: -1, flow: 0.08, opacityJitter: 0.32, flowJitter: 0.2, wetEdges: true,
  }
  const paper = [0.96, 0.94, 0.9] as [number, number, number]
  const look = (b: typeof faint) => renderScene(b, 5, { w: 60, h: 36, fg: [0.12, 0.11, 0.14], bg: [0.77, 0.33, 0.25], paper, plain: true, step: 'tip', scribble: [], draft: true }).rgb
  const ink = (l: ArrayLike<number>) => { let d = 0; for (let i = 3; i < l.length; i++) d += Math.abs(l[i] - l[i % 3]); return d / l.length }

  it('never passes a faint parent on: every new card paints at least MIN_INK', () => {
    expect(ink(look(faint))).toBeLessThan(MIN_INK)
    for (const seed of [1, 2, 3]) {
      const { brushes } = exploreRound([faint], [], seed, { look })
      for (const b of brushes.slice(1)) expect(ink(look(b))).toBeGreaterThanOrEqual(MIN_INK)
    }
  })

  it('repairs only parts that are not kept', () => {
    const { brushes } = exploreRound([faint], ['flow', 'motion'], 4, { look })
    const kept = [...genesOf('flow'), ...genesOf('motion'), ...genesOf('stroke')]
    for (const b of brushes) for (const g of kept) expect(b[g.id]).toEqual(faint[g.id as keyof typeof faint])
  })
})
