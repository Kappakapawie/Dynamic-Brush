import { describe, expect, it } from 'vitest'
import { GENES, genesOf, type StepId, STEPS } from '../src/engine/brush'
import { materialBrush } from '../src/engine/material'
import { ALL_STEPS, ASPECTS, breed, distance, exploreRound, fantasyScore, findSpecial, firstGeneration, MIN_INK, nudgesFor, OPPOSITE_NUDGE, stepsToVary } from '../src/engine/evolve'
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

  it('several pushes at once push in all their directions', () => {
    const base = { ...parent, tipRoughness: 0.2, tipHardness: 0.5 }
    const kids = breed([base], { step: 'tip', fine: true, nudge: ['rougher', 'softer'], locks: new Set() }, 2)
    const avg = (id: string) => kids.slice(1).reduce((a, k) => a + (k[id] as number), 0) / 8
    expect(avg('tipRoughness')).toBeGreaterThan(0.25)
    expect(avg('tipHardness')).toBeLessThan(0.45)
  })

  it('opposite pushes cancel out instead of fighting', () => {
    expect(OPPOSITE_NUDGE.rougher).toBe('smoother')
    expect(OPPOSITE_NUDGE.smoother).toBe('rougher')
    expect(OPPOSITE_NUDGE.scattered).toBe('tighter')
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

describe('Explore rounds (every card its own experiment)', () => {
  const later = { depth: 5 }
  const genesOfAspects = (ids: string[]) => ASPECTS.filter((a) => ids.includes(a.id)).flatMap((a) => a.steps).flatMap((st) => genesOf(st))
  const changed = (a: typeof parent, b: typeof parent) => GENES.filter((g) => a[g.id] !== b[g.id]).map((g) => g.id)

  it('makes the first rounds all wild, and different from each other', () => {
    const { brushes, tags } = exploreRound([parent], [], 7, { depth: 0 })
    expect(brushes).toHaveLength(9)
    expect(tags[0]).toBeNull()
    // a material with grades: two true-to-the-tool cards first (spec 007), the rest all new
    expect(tags.filter((t) => t === 'True to the tool')).toHaveLength(2)
    expect(tags.slice(1).every((t) => t === 'All new' || t === 'True to the tool')).toBe(true)
    const wildSum = (bs: typeof brushes, ts: typeof tags) => bs.reduce((a, b, i) => (i > 0 && ts[i] !== 'True to the tool' ? a + distance(b, parent, GENES) : a), 0)
    const lr = exploreRound([parent], [], 7, later)
    const early = wildSum(brushes, tags)
    const late = wildSum(lr.brushes, lr.tags)
    expect(early).toBeGreaterThan(late)
  })

  it('later rounds: a close card, "Your X" experiments, then wild cards', () => {
    const { tags } = exploreRound([parent], [], 7, later)
    expect(tags).toContain('A little different')
    expect(tags.some((t) => /^Your colours & mixing · new /.test(t ?? ''))).toBe(true)
    expect(tags.filter((t) => t?.startsWith('Your ')).length).toBeGreaterThanOrEqual(3)
    expect(tags.filter((t) => t === 'True to the tool')).toHaveLength(2)
    expect(tags).toContain('All new')
  })

  it('an experiment card keeps its anchor part unchanged', () => {
    const { brushes, tags } = exploreRound([parent], [], 11, later)
    const anchorOf: Record<string, string[]> = { 'colours & mixing': ['colour', 'flow'], colour: ['colour'], shape: ['shape'], motion: ['motion'], flow: ['flow'] }
    brushes.forEach((b, i) => {
      const m = tags[i]?.match(/^Your (.+?) · /)
      if (!m || !anchorOf[m[1]]) return
      for (const g of genesOfAspects(anchorOf[m[1]])) expect(b[g.id], `${tags[i]}: ${g.id}`).toEqual(parent[g.id])
      expect(changed(b, parent).length).toBeGreaterThan(0)
    })
  })

  it('never changes a part the user keeps, on any card or round', () => {
    for (const depth of [0, 5]) {
      const { brushes } = exploreRound([parent], ['shape', 'texture'], 8, { depth })
      for (const b of brushes) for (const g of genesOfAspects(['shape', 'texture'])) expect(b[g.id]).toEqual(parent[g.id])
    }
  })

  it('♥ parts change only on the close card', () => {
    const { brushes, tags } = exploreRound([parent], [], 9, { depth: 5, heart: ['texture'] })
    expect(tags).toContain('Closer to ♥')
    brushes.forEach((b, i) => { if (tags[i] !== 'Closer to ♥') for (const g of genesOfAspects(['texture'])) expect(b[g.id]).toEqual(parent[g.id]) })
  })
})

describe('Work on', () => {
  const genesOfAspects = (ids: string[]) => ASPECTS.filter((a) => ids.includes(a.id)).flatMap((a) => a.steps).flatMap((st) => genesOf(st))
  it('changes the worked-on part on every card and nothing else', () => {
    // Texture leaves the tip free (Charcoal would only allow grainy or torn tips)
    const tex = materialBrush('texture')
    const { brushes, tags } = exploreRound([tex], [], 12, { depth: 5, work: ['shape'] })
    const others = genesOfAspects(['texture', 'motion', 'colour', 'flow'])
    brushes.slice(1).forEach((b, i) => {
      for (const g of others) expect(b[g.id], `${tags[i + 1]}: ${g.id}`).toEqual(tex[g.id])
      expect(distance(b, tex, genesOf('tip'))).toBeGreaterThan(0)
    })
    expect(new Set(brushes.map((b) => b.tipForm)).size).toBeGreaterThanOrEqual(3)
    expect(tags.filter((t) => t === 'New shape').length).toBe(7)
  })
  it('works on spread alone, even while Motion is kept: tight on the left, wide on the right', () => {
    const spread = ['scatter', 'bothAxes', 'count', 'countJitter', 'scatterControl']
    let left = 0, right = 0
    for (const seed of [21, 22, 23]) {
      const { brushes, tags } = exploreRound([parent], ['motion'], seed, { depth: 5, work: ['spread'] })
      for (const b of brushes) for (const g of GENES) if (!spread.includes(g.id)) expect(b[g.id], g.id).toEqual(parent[g.id])
      expect(tags.filter((t) => t === 'New spread').length).toBe(7)
      left += (brushes[3].scatter as number) + (brushes[6].scatter as number)
      right += (brushes[5].scatter as number) + (brushes[8].scatter as number)
    }
    expect(right).toBeGreaterThan(left)
  })
  it('never works on a kept part', () => {
    const { brushes } = exploreRound([parent], ['shape'], 13, { depth: 5, work: ['shape', 'texture'] })
    for (const b of brushes) for (const g of genesOf('tip')) expect(b[g.id]).toEqual(parent[g.id])
  })
})

describe('realistic (left) to fantasy (right)', () => {
  const col = (i: number) => i % 3
  it('places cards so every left card is more realistic than every right card', () => {
    for (const depth of [0, 5]) for (const seed of [3, 4, 5]) {
      const { brushes } = exploreRound([parent], [], seed, { depth })
      const f = brushes.map((b) => fantasyScore(b))
      const left = [3, 6].map((i) => f[i]), right = [2, 5, 8].map((i) => f[i])
      expect(Math.max(...left)).toBeLessThanOrEqual(Math.min(...right))
      expect(col(0)).toBe(0) // your brush stays top-left
    }
  })
  it('makes the fantasy column clearly crazier than the realistic one', () => {
    let l = 0, r = 0
    for (const seed of [1, 2, 3, 4]) {
      const { brushes } = exploreRound([parent], [], seed, { depth: 5 })
      l += fantasyScore(brushes[3]) + fantasyScore(brushes[6])
      r += fantasyScore(brushes[5]) + fantasyScore(brushes[8])
    }
    expect(r).toBeGreaterThan(l * 2)
  })
  it('ramps up: early rounds are far less crazy than late ones, and the left column stays realistic', () => {
    // averaged over 24 seeds: with 6 the ratio swung 0.57-0.69 by seed luck alone (about 0.6 on average)
    const seeds = Array.from({ length: 24 }, (_, i) => i + 1)
    const total = (depth: number) => seeds.reduce((a, seed) => a + exploreRound([parent], [], seed, { depth }).brushes.slice(1).reduce((x, b) => x + fantasyScore(b), 0), 0)
    expect(total(1)).toBeLessThan(total(8) * 0.65)
    for (const depth of [1, 8]) for (const seed of [1, 2]) {
      const { brushes } = exploreRound([parent], [], seed, { depth })
      expect(fantasyScore(brushes[3])).toBeLessThan(1.2)
    }
  })
  it('scores a rainbow scatter brush above a pencil', () => {
    const pencil = materialBrush('pencil')
    const crazy = { ...pencil, colorOn: true, hueJitter: 0.4, scatter: 2.5, count: 5, blendMode: 'linearBurn' }
    expect(fantasyScore(crazy)).toBeGreaterThan(fantasyScore(pencil) + 2)
  })
})

describe('♥ find what is special', () => {
  it('finds the part that was made different', () => {
    const look = (b: typeof parent) => renderScene(b, 5, { w: 60, h: 36, fg: [0.1, 0.1, 0.1], bg: [0.8, 0.3, 0.2], paper: [0.96, 0.94, 0.9], plain: true, step: 'tip', scribble: [], draft: true }).rgb
    const card = { ...parent, grainOn: true, grainType: 'crosshatch', grainMode: 'subtract', grainDepth: 1, grainScale: 1.5 }
    const { special, scores } = findSpecial(card, parent, look)
    expect(special).toEqual(['texture'])
    expect(scores.find((x) => x.aspect === 'shape')!.score).toBe(0)
  })
})

describe('nudges', () => {
  it('Less broken mends a broken stroke: no second tip, smaller gaps and holes (opposite of More broken)', () => {
    const base = { ...materialBrush('charcoal'), dualOn: true, dualScatter: 1, spacing: 0.5, tipPorosity: 0.6, sizeJitter: 0.5 }
    const kids = breed([base], { step: ['tip', 'breakup', 'stroke'], fine: true, nudge: 'whole', locks: new Set() }, 5).slice(1)
    const avg = (id: string) => kids.reduce((a, k) => a + (k[id] as number), 0) / kids.length
    for (const k of kids) expect(k.dualOn).toBe(false)
    expect(avg('spacing')).toBeLessThan(0.5)
    expect(avg('tipPorosity')).toBeLessThan(0.6)
    expect(avg('sizeJitter')).toBeLessThan(0.5)
    expect(OPPOSITE_NUDGE.whole).toBe('broken')
  })

  it('Tighter taper thins the line at light pressure; Wider taper keeps it full (an opposite pair)', () => {
    const base = { ...materialBrush('charcoal'), sizeControl: 'off', minDiameter: 0.5 }
    const avg = (id: string) => { const kids = breed([base], { step: ['stroke', 'motion'], fine: true, nudge: id, locks: new Set() }, 3).slice(1); return { min: kids.reduce((a, k) => a + (k.minDiameter as number), 0) / kids.length, kids } }
    const tight = avg('taper'), wide = avg('wide')
    expect(tight.min).toBeLessThan(0.4)
    expect(wide.min).toBeGreaterThan(0.6)
    for (const k of tight.kids) expect(k.sizeControl).toBe('pressure')
    expect(OPPOSITE_NUDGE.taper).toBe('wide')
    expect(nudgesFor('stroke').map((x) => x.id)).toEqual(expect.arrayContaining(['taper', 'wide']))
  })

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

  it('keeps cards visible on dark paper (darkening blend modes are repaired)', () => {
    const dark = [0.07, 0.08, 0.16] as [number, number, number]
    const lookDark = (b: typeof faint) => renderScene(b, 5, { w: 60, h: 36, fg: [0.88, 0.33, 0.6], bg: [0.42, 0.36, 1], paper: dark, plain: true, step: 'tip', scribble: [], draft: true }).rgb
    const multiply = { ...materialBrush('watercolour'), blendMode: 'multiply' }
    for (const seed of [1, 2]) {
      const { brushes } = exploreRound([multiply], [], seed, { look: lookDark, depth: 5 })
      for (const b of brushes.slice(1)) expect(ink(lookDark(b))).toBeGreaterThanOrEqual(MIN_INK)
    }
  })

  it('repairs only parts that are not kept', () => {
    const { brushes } = exploreRound([faint], ['flow', 'motion'], 4, { look })
    const kept = [...genesOf('flow'), ...genesOf('motion'), ...genesOf('stroke')]
    for (const b of brushes) for (const g of kept) expect(b[g.id]).toEqual(faint[g.id as keyof typeof faint])
  })
})
