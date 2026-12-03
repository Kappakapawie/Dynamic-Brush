import { describe, expect, it } from 'vitest'
import { GENES, genesOf, materialBrush, type StepId, STEPS } from '../src/engine/brush'
import { breed, nudgesFor, strengthFor } from '../src/engine/evolve'

const parent = materialBrush('charcoal')

describe('breed', () => {
  it('returns the parent first and eight children', () => {
    const kids = breed([parent], { step: 'tip', strength: 0.6 }, 1)
    expect(kids).toHaveLength(9)
    expect(kids[0]).toEqual(parent)
    for (const k of kids.slice(1)) expect(k).not.toEqual(parent)
  })

  it('only changes genes of the current step', () => {
    for (const { id } of STEPS) {
      const own = new Set(genesOf(id as StepId).map((g) => g.id))
      for (const k of breed([parent], { step: id as StepId, strength: 1 }, 5))
        for (const g of GENES) if (!own.has(g.id)) expect(k[g.id]).toEqual(parent[g.id])
    }
  })

  it('never changes locked genes', () => {
    const locks = new Set(['tipRoughness', 'tipForm', 'angle'])
    for (const k of breed([parent], { step: 'tip', strength: 1, locks }, 9))
      for (const id of locks) expect(k[id]).toEqual(parent[id])
  })

  it('keeps every value inside its range', () => {
    let gen = [parent]
    for (let round = 0; round < 20; round++) {
      const step = STEPS[round % STEPS.length].id
      gen = breed([gen[1 + (round % 8)] ?? gen[0]], { step, strength: 1 }, round)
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
    const kids = breed([parent, other], { step: 'tip', strength: 0 }, 3)
    const ids = genesOf('tip').map((g) => g.id)
    const fromOther = kids.slice(1).some((k) => ids.some((id) => k[id] === other[id] && other[id] !== parent[id]))
    expect(fromOther).toBe(true)
  })

  it('a nudge pushes all children in its direction', () => {
    const base = { ...parent, tipRoughness: 0.2 }
    const kids = breed([base], { step: 'tip', strength: 0.2, nudge: 'rougher', locks: new Set() }, 2)
    const avg = kids.slice(1).reduce((a, k) => a + (k.tipRoughness as number), 0) / 8
    expect(avg).toBeGreaterThan(0.25)
  })

  it('is deterministic for a seed', () => {
    expect(breed([parent], { step: 'grain', strength: 0.5 }, 4)).toEqual(breed([parent], { step: 'grain', strength: 0.5 }, 4))
  })
})

describe('strength and nudges', () => {
  it('narrows with rounds, Explore resets it', () => {
    expect(strengthFor(0, false)).toBeGreaterThan(strengthFor(5, false))
    expect(strengthFor(50, false)).toBeGreaterThan(0)
    expect(strengthFor(50, true)).toBe(1)
  })

  it('offers only nudges that touch the current step', () => {
    expect(nudgesFor('colour').map((x) => x.id)).toContain('livelier')
    expect(nudgesFor('tip').map((x) => x.id)).not.toContain('livelier')
  })
})
