import { type Brush, clampGene, GENE_BY_ID, type Gene, genesOf, type StepId } from './brush'
import { rng, type Rng } from './random'

/** Word nudges: named directions in settings space. Only genes of the current step apply. */
export const NUDGES: { id: string; label: string; deltas: Record<string, number | boolean> }[] = [
  { id: 'rougher', label: 'Rougher', deltas: { tipRoughness: 0.25, tipPorosity: 0.15, grainDepth: 0.2, grainContrast: 0.2, dualScatter: 0.3, angleJitter: 0.15, roundJitter: 0.15 } },
  { id: 'smoother', label: 'Smoother', deltas: { tipRoughness: -0.25, tipPorosity: -0.15, grainDepth: -0.2, grainContrast: -0.2, dualScatter: -0.3, angleJitter: -0.15, roundJitter: -0.15 } },
  { id: 'softer', label: 'Softer', deltas: { tipHardness: -0.25, grainBrightness: 0.15, flow: -0.15, opacity: -0.1, minDiameter: 0.1 } },
  { id: 'harder', label: 'Crisper', deltas: { tipHardness: 0.25, grainBrightness: -0.1, flow: 0.15, opacity: 0.1 } },
  { id: 'wetter', label: 'Wetter', deltas: { wetEdges: true, flow: -0.2, tipHardness: -0.15, spacing: -0.04, grainDepth: -0.15 } },
  { id: 'drier', label: 'Drier', deltas: { wetEdges: false, flow: 0.1, tipPorosity: 0.2, grainDepth: 0.25, spacing: 0.05 } },
  { id: 'broken', label: 'More broken', deltas: { tipPorosity: 0.25, dualOn: true, dualScatter: 0.4, spacing: 0.1, sizeJitter: 0.15, grainDepth: 0.2 } },
  { id: 'finer', label: 'Finer grain', deltas: { grainScale: -0.35, tipDetail: 1.2, dualSize: -0.2 } },
  { id: 'coarser', label: 'Coarser grain', deltas: { grainScale: 0.35, tipDetail: -1.2, dualSize: 0.2 } },
  { id: 'scattered', label: 'More scattered', deltas: { scatter: 0.5, count: 1, countJitter: 0.2, sizeJitter: 0.15 } },
  { id: 'tighter', label: 'Tighter', deltas: { scatter: -0.5, count: -1, sizeJitter: -0.15, angleJitter: -0.15 } },
  { id: 'livelier', label: 'More colour life', deltas: { colorOn: true, hueJitter: 0.04, satJitter: 0.1, briJitter: 0.1, fgbgJitter: 0.15 } },
  { id: 'calmer', label: 'Calmer colour', deltas: { hueJitter: -0.04, satJitter: -0.1, briJitter: -0.1, fgbgJitter: -0.15 } },
]

export function nudgesFor(step: StepId) {
  const ids = new Set(genesOf(step).map((g) => g.id))
  return NUDGES.filter((nd) => Object.keys(nd.deltas).some((k) => ids.has(k)))
}

export type BreedOptions = {
  step: StepId
  /** Gene ids that must not change. */
  locks?: ReadonlySet<string>
  /** 0..1: how far children move from their parents. */
  strength: number
  nudge?: string
  /** How many brushes to return; the first is always the (first) parent. */
  count?: number
}

/** Mutation strength after `rounds` rounds in a step: starts wide, narrows, never stops. */
export function strengthFor(rounds: number, explore: boolean): number {
  return explore ? 1 : Math.max(0.12, 0.65 * 0.8 ** rounds)
}

function mutateGene(g: Gene, v: Brush[string], strength: number, r: Rng): Brush[string] {
  switch (g.kind) {
    case 'num':
    case 'int': {
      const span = g.max! - g.min!
      return clampGene(g, (v as number) + r.gauss() * strength * span * 0.35)
    }
    case 'seed':
      return r.next() < strength * 0.6 ? r.int(99999) : v
    case 'bool':
      return r.next() < strength * 0.3 ? !v : v
    case 'enum':
      return r.next() < strength * 0.35 ? r.pick(g.options!) : v
  }
}

/**
 * Breed the next generation within one step. One parent: mutate around it. Several:
 * cross gene by gene, then mutate. Genes outside the step, fixed genes and locked genes
 * are copied from the first parent unchanged.
 */
export function breed(parents: Brush[], opts: BreedOptions, seed: number): Brush[] {
  if (parents.length === 0) throw new Error('breed needs at least one parent')
  const r = rng(seed)
  const count = opts.count ?? 9
  const locks = opts.locks ?? new Set<string>()
  const genes = genesOf(opts.step).filter((g) => !locks.has(g.id))
  const nudge = opts.nudge ? NUDGES.find((x) => x.id === opts.nudge) : undefined
  const out: Brush[] = [{ ...parents[0] }]
  for (let c = 1; c < count; c++) {
    const child: Brush = { ...parents[0] }
    // crossover
    if (parents.length > 1) for (const g of genes) child[g.id] = r.pick(parents)[g.id]
    // nudge: a push in a named direction, with some variety per child
    if (nudge) {
      for (const [id, dv] of Object.entries(nudge.deltas)) {
        const g = GENE_BY_ID[id]
        if (!g || g.step !== opts.step || locks.has(id)) continue
        if (typeof dv === 'boolean') child[id] = dv
        else child[id] = clampGene(g, (child[id] as number) + dv * (g.kind === 'num' ? (g.max! - g.min!) * 0.5 : 1) * (0.5 + r.next()))
      }
    }
    // mutation: each gene changes with a probability that rises with strength
    const pGene = 0.25 + 0.45 * opts.strength
    let changed = false
    for (const g of genes) {
      if (r.next() < pGene) {
        const nv = mutateGene(g, child[g.id], opts.strength * (nudge ? 0.5 : 1), r)
        if (nv !== child[g.id]) changed = true
        child[g.id] = nv
      }
    }
    // never return a plain copy of the parent as a "variation"
    if (!changed && !nudge && genes.length > 0) {
      const g = r.pick(genes)
      child[g.id] = g.kind === 'bool' ? !child[g.id] : mutateGene(g, child[g.id], 1, r)
    }
    out.push(child)
  }
  return out
}

/** A first generation from a material: the material itself plus wide variations at the Tip step. */
export function firstGeneration(base: Brush, seed: number): Brush[] {
  return breed([base], { step: 'tip', strength: 0.8 }, seed)
}
