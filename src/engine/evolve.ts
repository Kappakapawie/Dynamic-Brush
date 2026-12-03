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

export function nudgesFor(steps: StepId | readonly StepId[]) {
  const ids = new Set((typeof steps === 'string' ? [steps] : steps).flatMap((st) => genesOf(st)).map((g) => g.id))
  return NUDGES.filter((nd) => Object.keys(nd.deltas).some((k) => ids.has(k)))
}

/** What the player can keep while exploring: plain-language groups of steps. */
export const ASPECTS: { id: string; label: string; steps: StepId[] }[] = [
  { id: 'shape', label: 'Shape', steps: ['tip'] },
  { id: 'texture', label: 'Texture', steps: ['grain', 'breakup'] },
  { id: 'motion', label: 'Motion', steps: ['stroke', 'motion'] },
  { id: 'colour', label: 'Colour', steps: ['colour'] },
  { id: 'flow', label: 'Flow', steps: ['flow'] },
]

export type BreedOptions = {
  /** The step, or several steps (Explore varies every step that is not kept). */
  step: StepId | readonly StepId[]
  /** Gene ids that must not change. */
  locks?: ReadonlySet<string>
  /** All eight children wild (new random values), instead of the usual close-to-wild spread. */
  explore?: boolean
  /** Only small variations, for fine-tuning a brush you nearly like. */
  fine?: boolean
  nudge?: string
  /** How many brushes to return; the first is always the (first) parent. */
  count?: number
  /**
   * A small rendering of a brush (any numbers, same length for every brush). When given,
   * cards are chosen to LOOK different, not just to have different numbers.
   */
  look?: (b: Brush) => ArrayLike<number>
  /** Per card: which steps it varies and how strongly (overrides `step` and the spread). */
  plan?: { steps: StepId[]; strength: number }[]
}

/**
 * Settings that make a motion control visible at all: a control on angle or roundness does
 * nothing on a round tip, a scatter control nothing without scatter, a size control little
 * with a high minimum size. In the Motion step, a child that switches such a control on
 * gets its partner setting moved to where the effect shows (outside the step's own genes).
 */
const PARTNERS: Record<string, { gene: string; fix: (c: Brush, r: Rng) => void }> = {
  angleControl: { gene: 'roundness', fix: (c, r) => { if ((c.roundness as number) > 0.6) c.roundness = 0.2 + r.next() * 0.3 } },
  roundControl: { gene: 'minRoundness', fix: (c, r) => { if ((c.minRoundness as number) > 0.5) c.minRoundness = 0.1 + r.next() * 0.2 } },
  scatterControl: { gene: 'scatter', fix: (c, r) => { if ((c.scatter as number) < 0.3) c.scatter = 0.5 + r.next() } },
  sizeControl: { gene: 'minDiameter', fix: (c, r) => { if ((c.minDiameter as number) > 0.4) c.minDiameter = r.next() * 0.3 } },
}

/**
 * Every round fans out from the pick: one close variation, three clear ones and four
 * wild ones (whole new looks). It never narrows with rounds,
 * so there is always plenty to choose from; picking a close card is how you fine-tune.
 */
export const SPREAD = [0.2, 0.55, 0.55, 0.55, 1, 1, 1, 1]
export const FINE = [0.05, 0.06, 0.08, 0.1, 0.12, 0.14, 0.17, 0.2]
const WILD = 1

/** Random value anywhere in the gene's range. */
function reroll(g: Gene, r: Rng): Brush[string] {
  switch (g.kind) {
    case 'num': return clampGene(g, g.min! + r.next() * (g.max! - g.min!))
    case 'int':
    case 'seed': return clampGene(g, g.min! + r.int(g.max! - g.min! + 1))
    case 'bool': return r.next() < (g.id === 'grainOn' ? 0.75 : 0.5) // texture is what makes most brushes interesting
    case 'enum': return r.pick(g.options!)
  }
}

function mutateGene(g: Gene, v: Brush[string], strength: number, r: Rng): Brush[string] {
  if (strength >= WILD && r.next() < 0.6) return reroll(g, r)
  switch (g.kind) {
    case 'num':
    case 'int': {
      const span = g.max! - g.min!
      return clampGene(g, (v as number) + r.gauss() * strength * span * 0.45)
    }
    case 'seed':
      return r.next() < 0.3 + strength * 0.7 ? r.int(99999) : v
    case 'bool':
      return r.next() < strength * 0.35 ? !v : v
    case 'enum':
      return r.next() < strength * 0.6 ? r.pick(g.options!) : v
  }
}

/** How different two brushes look in one step's genes, 0 = same. */
export function distance(a: Brush, b: Brush, genes: Gene[]): number {
  let d = 0
  for (const g of genes) {
    const x = a[g.id], y = b[g.id]
    if (g.kind === 'num' || g.kind === 'int') d += Math.abs((x as number) - (y as number)) / (g.max! - g.min!)
    else if (x !== y) d += g.kind === 'seed' ? 0.5 : 1
  }
  return d
}

/** How much paint a look shows: difference from its top-left pixel (the paper). */
function inkOf(look: ArrayLike<number>): number {
  let d = 0
  for (let i = 3; i < look.length; i++) d += Math.abs(look[i] - look[i % 3])
  return d / look.length
}

/**
 * The least paint a card may show (on the tiny look), whatever the parent has. Healthy
 * materials show 0.036-0.12; brushes that compound fades, low flow and inverted grain
 * drift below 0.01 and look "destroyed". Without a fixed floor a faint pick lets every
 * later card be just as faint.
 */
export const MIN_INK = 0.02

/**
 * Settings that make a brush paint less, each with a way back to healthy, tried in order
 * until the brush shows enough paint again. Locked settings are left alone.
 */
const FADERS: { genes: string[]; fix: (c: Brush) => void }[] = [
  { genes: ['flow', 'opacity'], fix: (c) => { c.flow = Math.max(c.flow as number, 0.45); c.opacity = Math.max(c.opacity as number, 0.7) } },
  { genes: ['opacityControl', 'flowControl', 'sizeControl'], fix: (c) => { for (const k of ['opacityControl', 'flowControl', 'sizeControl']) if (c[k] === 'fade' || c[k] === 'tilt') c[k] = 'pressure' } },
  { genes: ['grainDepth', 'grainInvert', 'grainBrightness'], fix: (c) => { c.grainDepth = Math.min(c.grainDepth as number, 0.6); c.grainInvert = false; c.grainBrightness = Math.max(c.grainBrightness as number, 0) } },
  { genes: ['scatter', 'tipPorosity', 'minDiameter'], fix: (c) => { c.scatter = Math.min(c.scatter as number, 0.8); c.tipPorosity = Math.min(c.tipPorosity as number, 0.4); c.minDiameter = Math.max(c.minDiameter as number, 0.3) } },
  { genes: ['grainMode', 'grainEachTip'], fix: (c) => { c.grainMode = 'multiply'; c.grainEachTip = false; c.grainBrightness = Math.max(c.grainBrightness as number, 0.2) } },
  { genes: ['dualOn', 'opacityJitter', 'flowJitter'], fix: (c) => { c.dualOn = false; c.opacityJitter = Math.min(c.opacityJitter as number, 0.3); c.flowJitter = Math.min(c.flowJitter as number, 0.3) } },
  { genes: ['briJitter', 'fgbgJitter', 'purity'], fix: (c) => { c.briJitter = Math.min(c.briJitter as number, 0.3); c.fgbgJitter = Math.min(c.fgbgJitter as number, 0.4); c.purity = Math.max(c.purity as number, -0.3) } },
  { genes: ['spacing', 'sizeJitter'], fix: (c) => { c.spacing = Math.min(c.spacing as number, 0.25); c.sizeJitter = Math.min(c.sizeJitter as number, 0.4) } },
  { genes: ['roundness', 'minRoundness', 'roundJitter'], fix: (c) => { c.roundness = Math.max(c.roundness as number, 0.55); c.minRoundness = Math.max(c.minRoundness as number, 0.4); c.roundJitter = Math.min(c.roundJitter as number, 0.3) } },
  { genes: ['grainOn'], fix: (c) => { c.grainOn = false } },
]

/**
 * Pull a too-faint brush back step by step until its look shows `minInk` paint. Only
 * settings in `free` (the ones this card may vary; never a kept part) are touched.
 */
function repairInk(c: Brush, look: (b: Brush) => ArrayLike<number>, minInk: number, free: ReadonlySet<string>): { b: Brush; look: ArrayLike<number> } {
  let cur = c, l = look(c)
  for (const f of FADERS) {
    if (inkOf(l) >= minInk) break
    const next = { ...cur }
    f.fix(next)
    let moved = false
    for (const g of f.genes) {
      if (!free.has(g)) next[g] = cur[g]
      else if (next[g] !== cur[g]) moved = true
    }
    if (!moved) continue
    cur = next
    l = look(cur)
  }
  return { b: cur, look: l }
}

function pixelDistance(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let d = 0
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i])
  return d / a.length
}

/**
 * The settings that give a brush its character (and its card label). Wild cards always
 * get a new tip form and texture, clear ones often one of them, so a round offers
 * different kinds of brush, not nine versions of one.
 */
const CHARACTER = ['tipForm', 'grainType', 'dualForm']

function child(parents: Brush[], genes: Gene[], strength: number, nudge: (typeof NUDGES)[number] | undefined, steps: readonly StepId[], locks: ReadonlySet<string>, r: Rng): Brush {
  const c: Brush = { ...parents[0] }
  // crossover
  if (parents.length > 1) for (const g of genes) c[g.id] = r.pick(parents)[g.id]
  // nudge: a push in a named direction, with some variety per child
  if (nudge) {
    for (const [id, dv] of Object.entries(nudge.deltas)) {
      const g = GENE_BY_ID[id]
      if (!g || !steps.includes(g.step) || locks.has(id)) continue
      if (typeof dv === 'boolean') c[id] = dv
      else c[id] = clampGene(g, (c[id] as number) + dv * (g.kind === 'num' ? (g.max! - g.min!) * 0.5 : 1) * (0.5 + r.next()))
    }
  }
  // mutation: each gene changes with a probability that rises with strength
  // about 3 genes change in a close variation, 9 in a clear one, 20 in a wild one (all, in a small step)
  const pGene = Math.min(1, (2 + 18 * Math.min(1, strength) ** 1.5) / Math.max(1, genes.length))
  for (const g of genes) if (r.next() < pGene) c[g.id] = mutateGene(g, c[g.id], strength * (nudge ? 0.5 : 1), r)
  if (!nudge && strength >= 0.5) {
    const own = genes.filter((g) => CHARACTER.includes(g.id))
    const pick = strength >= WILD ? own : own.length && r.next() < 0.6 ? [r.pick(own)] : []
    for (const g of pick) {
      const was = c[g.id]
      for (let k = 0; k < 4 && c[g.id] === was; k++) c[g.id] = r.pick(g.options!)
    }
    if (strength >= WILD && genes.some((g) => g.id === 'grainOn') && r.next() < 0.75) c.grainOn = true
  }
  // a partner may move when only Motion is bred (advanced), or when its own step is varied too (never a kept part)
  if (steps.includes('motion'))
    for (const [id, p] of Object.entries(PARTNERS)) {
      const own = GENE_BY_ID[p.gene].step
      if (c[id] !== 'off' && c[id] !== parents[0][id] && !locks.has(p.gene) && (steps.length === 1 || steps.includes(own))) p.fix(c, r)
    }
  return c
}

/**
 * Breed the next generation within one step. One parent: vary around it. Several:
 * cross gene by gene, then vary. Genes outside the step, fixed genes and locked genes
 * are copied from the first parent unchanged. For each card a few candidates are made
 * and the one most unlike the cards so far is kept, so the nine stay distinct.
 */
export function breed(parents: Brush[], opts: BreedOptions, seed: number): Brush[] {
  if (parents.length === 0) throw new Error('breed needs at least one parent')
  const r = rng(seed)
  const count = opts.count ?? 9
  const locks = opts.locks ?? new Set<string>()
  const steps = typeof opts.step === 'string' ? [opts.step] : opts.step
  const genes = steps.flatMap((st) => genesOf(st)).filter((g) => !locks.has(g.id))
  const nudge = opts.nudge ? NUDGES.find((x) => x.id === opts.nudge) : undefined
  const out: Brush[] = [{ ...parents[0] }]
  const looks = opts.look ? [opts.look(out[0])] : null
  // a parent that barely paints: the new cards grow from a repaired copy (card 0 stays as it is)
  if (looks && opts.look && inkOf(looks[0]) < MIN_INK) {
    const fixed = repairInk(parents[0], opts.look, MIN_INK, new Set(genes.map((g) => g.id))).b
    parents = [fixed, ...parents.slice(1)]
  }
  // a card that barely paints is a wasted choice: needs at least 60% of the parent's paint
  const minInk = looks ? Math.max(inkOf(looks[0]) * 0.6, MIN_INK) : 0
  for (let k = 1; k < count; k++) {
    const slot = opts.plan?.[k - 1]
    const slotSteps = slot ? slot.steps : steps
    const slotGenes = slot ? slot.steps.flatMap((st) => genesOf(st)).filter((g) => !locks.has(g.id)) : genes
    const strength = slot ? slot.strength : opts.explore ? WILD : (opts.fine ? FINE : SPREAD)[(k - 1) % SPREAD.length]
    let best: Brush | null = null
    let bestLook: ArrayLike<number> | undefined
    let bestD = -1
    // a few tries per card; with a look, keep trying (up to 12) while every try is too faint
    for (let tries = 0; tries < 3 || (looks && bestD < 0 && tries < 12); tries++) {
      const c = child(parents, slotGenes, strength, nudge, slotSteps, locks, r)
      if (slot) for (const id of ENABLERS[slotSteps.length === 1 ? slotSteps[0] : ''] ?? []) if (!locks.has(id)) c[id] = true
      const cLook = opts.look?.(c)
      let d = Math.min(...out.map((o, j) => (looks && cLook ? pixelDistance(looks[j], cLook) : distance(o, c, slotGenes))))
      if (cLook && inkOf(cLook) < minInk) d = -0.5 // only if every try is this faint
      if (d > bestD) { best = c; bestD = d; bestLook = cLook }
    }
    // still too faint after every try (a faint parent): repair it rather than pass it on
    if (looks && opts.look && inkOf(bestLook!) < minInk) {
      ({ b: best, look: bestLook } = repairInk(best!, opts.look, minInk, new Set(slotGenes.map((g) => g.id))))
      // last resort: a small, safe variation of the parent
      for (let t = 0; t < 6 && inkOf(bestLook!) < minInk; t++) {
        const c = child(parents, slotGenes, 0.15, undefined, slotSteps, locks, r)
        const cl = opts.look(c)
        if (inkOf(cl) > inkOf(bestLook!)) { best = c; bestLook = cl }
      }
    }
    if (looks) looks.push(bestLook!)
    // never return a plain copy of a card already shown
    if (distance(best!, out[0], slotGenes) === 0 && slotGenes.length > 0) {
      const g = r.pick(slotGenes)
      best![g.id] = g.kind === 'bool' ? !best![g.id] : reroll(g, r)
    }
    out.push(best!)
  }
  return out
}

/** Switches a one-step focus turns on, so the card actually shows that part. */
const ENABLERS: Record<string, string[]> = { colour: ['colorOn'] }

/** What a card in an Explore round shows, in plain words. */
export type ExploreTag = 'close' | 'shape' | 'texture' | 'motion' | 'colour' | 'flow' | 'wild'
export const TAG_LABELS: Record<ExploreTag, string> = {
  close: 'A little different', shape: 'New shape', texture: 'New texture', motion: 'New motion',
  colour: 'New colour', flow: 'New flow', wild: 'Something new',
}

/**
 * One Explore round. The app plays with the locks itself: most cards keep your brush and
 * change one part (a new texture, new motion, a new tip shape...), so each card answers
 * "what if this part were different?"; one card is a small step and the rest are wild.
 * Parts the user keeps are never changed. Returns the nine brushes and a tag per card
 * (null for card 0, your brush).
 */
export function exploreRound(parents: Brush[], kept: readonly string[], seed: number, opts: { look?: BreedOptions['look']; nudge?: string } = {}): { brushes: Brush[]; tags: (ExploreTag | null)[] } {
  const free = ASPECTS.filter((a) => !kept.includes(a.id))
  if (free.length === 0) return { brushes: [{ ...parents[0] }], tags: [null] }
  // texture and shape change a brush the most, so they get a second card when there is room
  const order = ['texture', 'shape', 'motion', 'colour', 'flow', 'texture', 'shape']
  const focused = order.map((id) => free.find((a) => a.id === id)).filter((a): a is (typeof free)[number] => !!a)
  const plan: { steps: StepId[]; strength: number }[] = []
  const tags: ExploreTag[] = []
  const all = free.flatMap((a) => a.steps)
  plan.push({ steps: all, strength: 0.25 }); tags.push('close')
  for (const a of focused.slice(0, Math.min(focused.length, 5))) { plan.push({ steps: a.steps, strength: WILD }); tags.push(a.id as ExploreTag) }
  while (plan.length < 8) { plan.push({ steps: all, strength: WILD }); tags.push('wild') }
  const brushes = breed(parents, { step: all, plan, look: opts.look, nudge: opts.nudge }, seed)
  return { brushes, tags: [null, ...tags] } // card 0 is your brush
}

/** Every step: what Explore varies when nothing is kept. */
export const ALL_STEPS: StepId[] = ['tip', 'grain', 'breakup', 'stroke', 'motion', 'colour', 'flow']

/** Steps Explore varies when the given aspects are kept. */
export function stepsToVary(kept: readonly string[]): StepId[] {
  const keptSteps = new Set(ASPECTS.filter((a) => kept.includes(a.id)).flatMap((a) => a.steps))
  return ALL_STEPS.filter((st) => !keptSteps.has(st))
}

/** A first generation from a material: the material itself plus eight whole, different brushes. */
export function firstGeneration(base: Brush, seed: number, look?: BreedOptions['look']): Brush[] {
  return breed([base], { step: ALL_STEPS, look }, seed)
}
