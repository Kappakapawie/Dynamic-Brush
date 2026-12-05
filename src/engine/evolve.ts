import { type Brush, clampGene, FANCY_GRAINS, GENE_BY_ID, GENES, type Gene, genesOf, GRAIN_TYPES, REAL_GRAINS, type StepId } from './brush'
import { anchor, MATERIAL_BY_ID, materialBrush, ownTextures, trueToTool } from './material'
import { rng, type Rng } from './random'

/** Word nudges: named directions in settings space. Only genes of the current step apply. */
export const NUDGES: { id: string; label: string; deltas: Record<string, number | boolean | string> }[] = [
  { id: 'rougher', label: 'Rougher edges', deltas: { tipRoughness: 0.25, tipPorosity: 0.15, grainDepth: 0.2, grainContrast: 0.2, dualScatter: 0.3, angleJitter: 0.15, roundJitter: 0.15 } },
  { id: 'smoother', label: 'Smoother edges', deltas: { tipRoughness: -0.25, tipPorosity: -0.15, grainDepth: -0.2, grainContrast: -0.2, dualScatter: -0.3, angleJitter: -0.15, roundJitter: -0.15 } },
  { id: 'softer', label: 'Softer', deltas: { tipHardness: -0.25, grainBrightness: 0.15, flow: -0.15, opacity: -0.1, minDiameter: 0.1 } },
  { id: 'harder', label: 'Crisper', deltas: { tipHardness: 0.25, grainBrightness: -0.1, flow: 0.15, opacity: 0.1 } },
  { id: 'wetter', label: 'Wetter', deltas: { wetEdges: true, flow: -0.2, tipHardness: -0.15, spacing: -0.04, grainDepth: -0.15, wetness: 0.25 } },
  { id: 'drier', label: 'Drier', deltas: { wetEdges: false, flow: 0.1, tipPorosity: 0.2, grainDepth: 0.25, spacing: 0.05, wetness: -0.25 } },
  { id: 'broken', label: 'More broken', deltas: { tipPorosity: 0.25, dualOn: true, dualScatter: 0.4, spacing: 0.1, sizeJitter: 0.15, grainDepth: 0.2 } },
  { id: 'whole', label: 'Less broken', deltas: { tipPorosity: -0.25, dualOn: false, dualScatter: -0.4, spacing: -0.1, sizeJitter: -0.15 } },
  { id: 'finer', label: 'Finer grain', deltas: { grainScale: -0.35, tipDetail: 1.2, dualSize: -0.2 } },
  { id: 'coarser', label: 'Coarser grain', deltas: { grainScale: 0.35, tipDetail: -1.2, dualSize: 0.2 } },
  { id: 'scattered', label: 'More scattered', deltas: { scatter: 0.5, count: 1, countJitter: 0.2, sizeJitter: 0.15 } },
  { id: 'tighter', label: 'Less scattered', deltas: { scatter: -0.5, count: -1, sizeJitter: -0.15, angleJitter: -0.15 } },
  // how the width answers pressure: a tight taper (hairline at a light touch) or a wide one (stays full)
  { id: 'taper', label: 'Tighter taper', deltas: { sizeControl: 'pressure', minDiameter: -0.5 } },
  { id: 'wide', label: 'Wider taper', deltas: { minDiameter: 0.5 } },
  { id: 'livelier', label: 'More colour life', deltas: { colorOn: true, hueJitter: 0.04, satJitter: 0.1, briJitter: 0.1, fgbgJitter: 0.15 } },
  { id: 'calmer', label: 'Calmer colour', deltas: { hueJitter: -0.04, satJitter: -0.1, briJitter: -0.1, fgbgJitter: -0.15 } },
]

/** Pairs that pull opposite ways: choosing one switches the other off. */
export const OPPOSITE_NUDGE: Record<string, string> = Object.fromEntries(
  [['rougher', 'smoother'], ['softer', 'harder'], ['wetter', 'drier'], ['finer', 'coarser'], ['scattered', 'tighter'], ['broken', 'whole'], ['taper', 'wide'], ['livelier', 'calmer']]
    .flatMap(([a, b]) => [[a, b], [b, a]]),
)

/** One push from several: number deltas add up, switches take the last one. */
function combineNudges(ids: string | readonly string[] | undefined): (typeof NUDGES)[number] | undefined {
  const list = NUDGES.filter((nd) => (typeof ids === 'string' ? [ids] : ids ?? []).includes(nd.id))
  if (list.length <= 1) return list[0]
  const deltas: Record<string, number | boolean | string> = {}
  for (const nd of list) for (const [k, v] of Object.entries(nd.deltas)) deltas[k] = typeof v === 'number' && typeof deltas[k] === 'number' ? (deltas[k] as number) + v : v
  return { id: list.map((n) => n.id).join('+'), label: list.map((n) => n.label).join(' + '), deltas }
}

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

/**
 * Smaller parts you can "Work on" on their own (they live inside Motion). Working on one
 * changes only its settings, even while Motion is kept.
 */
export const DETAIL_ASPECTS: { id: string; label: string; genes: string[] }[] = [
  { id: 'spread', label: 'Spread', genes: ['scatter', 'bothAxes', 'count', 'countJitter', 'scatterControl'] },
  { id: 'jitter', label: 'Jitter', genes: ['sizeJitter', 'minDiameter', 'angleJitter', 'roundJitter', 'minRoundness', 'flipXJitter', 'flipYJitter'] },
]

/** Everything the "Work on" row offers: the five parts plus the detail parts. */
export const WORK_ASPECTS: { id: string; label: string }[] = [...ASPECTS, ...DETAIL_ASPECTS]

/** The step a gene belongs to (for the nudges shown while working on something). */
export const GENE_BY_ID_STEP = (id: string): StepId => GENE_BY_ID[id].step

/** Gene ids of the given work aspects (parts or details). */
export function workGenesOf(ids: readonly string[]): string[] {
  const out = ASPECTS.filter((a) => ids.includes(a.id)).flatMap((a) => a.steps).flatMap((st) => genesOf(st)).map((g) => g.id)
  for (const d of DETAIL_ASPECTS) if (ids.includes(d.id)) out.push(...d.genes)
  return [...new Set(out)]
}

export type BreedOptions = {
  /** The step, or several steps (Explore varies every step that is not kept). */
  step: StepId | readonly StepId[]
  /** Gene ids that must not change. */
  locks?: ReadonlySet<string>
  /** All eight children wild (new random values), instead of the usual close-to-wild spread. */
  explore?: boolean
  /** Only small variations, for fine-tuning a brush you nearly like. */
  fine?: boolean
  nudge?: string | readonly string[]
  /** How many brushes to return; the first is always the (first) parent. */
  count?: number
  /**
   * A small rendering of a brush (any numbers, same length for every brush). When given,
   * cards are chosen to LOOK different, not just to have different numbers.
   */
  look?: (b: Brush) => ArrayLike<number>
  /**
   * Per card: which steps (or exactly which genes) it varies and how strongly (overrides
   * `step` and the spread). `spice` also switches colour and mixing on and off at random;
   * `enable` switches settings on so the change shows.
   */
  plan?: PlanSlot[]
  /** Prefer candidates that look lively (layering, colour variety), not only different. */
  lively?: boolean
}

export type PlanSlot = {
  steps: StepId[]; strength: number; genes?: string[]; spice?: boolean; enable?: string[]
  /** Lean toward real art tools ('real') or past them ('fantasy'). */
  mood?: Mood
  /** How far this round may go past real tools, 0 (first round) .. 1 (after RAMP_ROUNDS). */
  heat?: number
  /** Build this card true to the tool (spec 007): the material's grades, not a mutation. */
  trueTool?: boolean
  /** Keep the picked card's texture (the close card): every other card gets a new one (spec 008). */
  keepTexture?: boolean
  /** Give this card a new texture even though its other changes are elsewhere (an experiment card). */
  newTexture?: boolean
}

/** Rounds until the middle and fantasy columns may go all the way (the user: "too extreme too quickly"). */
export const RAMP_ROUNDS = 8
export type Mood = 'real' | 'mid' | 'fantasy'

const num = (c: Brush, id: string) => c[id] as number
const EXOTIC_BLEND = new Set(['colorBurn', 'linearBurn'])
const EXOTIC_TEXTURE = new Set(['colorDodge', 'colorBurn', 'linearBurn', 'hardMix', 'overlay'])
const EXOTIC_DUAL = new Set(['colorDodge', 'colorBurn', 'linearBurn', 'hardMix', 'overlay'])

/**
 * How much a tip shows which way it points (0 round .. 1 squashed, ellipse or bristles). A round
 * tip turned at random looks like a hand turning a pencil or a stick of charcoal (spec 009), so
 * angle jitter only reads as fantasy, and is only capped, as far as the tip has a direction.
 */
export function tipOriented(b: Brush): number {
  return b.tipForm === 'ellipse' || b.tipForm === 'bristly' ? 1 : Math.min(1, (1 - num(b, 'roundness')) * 2)
}

/**
 * How far a brush goes past what real art tools do (0 = pencil-like). Rainbow colour
 * shifts, heavy scatter, many dabs per spot, wild jitter and exotic modes all add up.
 * Used to place cards from realistic (left) to fantasy (right).
 */
export function fantasyScore(b: Brush): number {
  let f = 0
  if (b.colorOn) f += (num(b, 'hueJitter') / 0.5) * 1.5 + num(b, 'satJitter') * 0.5 + num(b, 'briJitter') * 0.4 + num(b, 'fgbgJitter') * 0.3 + Math.abs(num(b, 'purity')) * 0.3
  const oriented = tipOriented(b)
  f += (num(b, 'scatter') / 3) * 1.2 + ((num(b, 'count') - 1) / 5) * 0.6 + num(b, 'sizeJitter') * 0.4 + num(b, 'angleJitter') * 0.5 * oriented + num(b, 'roundJitter') * 0.3
  if (b.flipXJitter) f += 0.15
  if (b.flipYJitter) f += 0.15
  if (EXOTIC_BLEND.has(b.blendMode as string)) f += 0.4
  if (b.grainOn && EXOTIC_TEXTURE.has(b.grainMode as string)) f += 0.4
  if (b.grainOn && b.grainInvert) f += 0.2
  if (b.dualOn) f += 0.3 + (num(b, 'dualScatter') / 2) * 0.3 + (EXOTIC_DUAL.has(b.dualMode as string) ? 0.3 : 0)
  if (num(b, 'spacing') > 0.5) f += 0.3
  f += num(b, 'opacityJitter') * 0.3 + num(b, 'flowJitter') * 0.2
  // a texture that isn't the tool's own leans right; a pattern or cosmic one more so
  if (foreignTexture(b)) f += FANCY_GRAINS.includes(b.grainType as string) ? 0.4 : 0.2
  if (unrealTexture(b)) f += 0.4
  return f
}

/**
 * Pull a brush toward what a real tool does (only genes the card may vary). `loose` 0 =
 * fully realistic caps; 1 = no caps at all; in between, each cap moves toward the gene's max.
 */
function tame(c: Brush, genes: Gene[], loose = 0) {
  const may = new Set(genes.map((g) => g.id))
  const cap = (id: string, hi: number) => {
    if (!may.has(id)) return
    const g = GENE_BY_ID[id]
    c[id] = clampGene(g, Math.min(num(c, id), hi + loose * (g.max! - hi)))
  }
  cap('hueJitter', 0.02); cap('satJitter', 0.15); cap('briJitter', 0.15); cap('fgbgJitter', 0.3)
  if (may.has('purity')) { const p = 0.2 + loose * 0.8; c.purity = Math.max(-p, Math.min(p, num(c, 'purity'))) }
  cap('scatter', 0.35); cap('count', 2); cap('countJitter', 0.2); cap('sizeJitter', 0.3); cap('angleJitter', 0.15 + (1 - tipOriented(c)) * 0.85); cap('roundJitter', 0.2)
  cap('spacing', 0.3); cap('dualScatter', 0.8); cap('opacityJitter', 0.2); cap('flowJitter', 0.2)
  if (loose >= 0.5) return // modes, flips and fancy textures are allowed once a round is loose enough
  // realistic cards meet real surfaces (paper, fabric, stone), not patterns or bark
  if (may.has('grainType') && FANCY_GRAINS.includes(c.grainType as string)) c.grainType = REAL_GRAINS[FANCY_GRAINS.indexOf(c.grainType as string) % REAL_GRAINS.length]
  if (may.has('flipXJitter')) c.flipXJitter = false
  if (may.has('flipYJitter')) c.flipYJitter = false
  if (may.has('blendMode') && EXOTIC_BLEND.has(c.blendMode as string)) c.blendMode = 'multiply'
  if (may.has('grainMode') && EXOTIC_TEXTURE.has(c.grainMode as string)) c.grainMode = 'height'
  if (may.has('grainInvert')) c.grainInvert = false
  if (may.has('dualMode') && EXOTIC_DUAL.has(c.dualMode as string)) c.dualMode = 'multiply'
}

/** The grade whose settings come closest to a card that wasn't built true to the tool. */
function nearestGrade(b: Brush): number {
  const ends = MATERIAL_BY_ID[b.material as string]?.grades?.ends
  if (!ends) return 0.5
  let best = 0.5, bestD = Infinity
  for (let k = 0; k <= 10; k++) {
    const t = k / 10, tb = trueToTool(b.material as string, t)
    let d = 0
    for (const id of Object.keys(ends[0])) {
      const g = GENE_BY_ID[id], x = tb[id], y = b[id]
      if (typeof x === 'number' && typeof y === 'number' && g.max !== undefined && g.min !== undefined) d += Math.abs(x - y) / (g.max - g.min || 1)
      else if (x !== y) d += 1
    }
    if (d < bestD) { bestD = d; best = t }
  }
  return best
}

/**
 * The grade of a true card: the first one near the grade you picked (or a random one), the
 * second far from it, so the left column offers two different real tools (a 2H and a 6B).
 */
function gradeFor(parent: Brush, idx: number, r: Rng): number {
  const at = typeof parent.grade === 'number' ? parent.grade : nearestGrade(parent)
  if (idx === 0) return Math.min(1, Math.max(0, at + (r.next() - 0.5) * 0.2))
  // at least 0.2 from the first card's grade (which is within 0.1 of yours)
  return at < 0.5 ? at + 0.3 + (0.7 - at) * r.next() : (at - 0.3) * r.next()
}

/** Does the brush use a texture that isn't its tool's own? */
const foreignTexture = (b: Brush) => { const own = ownTextures(b); return !!(b.grainOn && own && !own.includes(b.grainType as string)) }

/** A Texture-material card whose texture is unreal (not found in nature) leans right. */
const unrealTexture = (b: Brush) => b.material === 'texture' && !!b.grainOn && FANCY_GRAINS.includes(b.grainType as string)

/**
 * The textures a card may take, by column (decision 0027, spec 008). A tool with its own
 * textures: realistic cards use them; fantasy cards mostly leave them (real surfaces first,
 * anything once the round is hot); in between leans to them in early rounds. The Texture
 * material: realistic cards are real surfaces, fantasy cards unreal ones.
 */
function texturePool(c: Brush, mood: Mood | undefined, r: Rng, heat: number): readonly string[] {
  const own = ownTextures(c)
  if (own) {
    const others = (heat < 0.5 ? REAL_GRAINS : GRAIN_TYPES).filter((t) => !own.includes(t))
    if (mood === 'real') return own
    if (mood === 'mid') return r.next() < 0.6 * (1 - heat) ? own : others
    if (mood === 'fantasy') return r.next() < 0.25 + 0.45 * heat ? others : own
    return GRAIN_TYPES
  }
  if (c.material === 'texture') {
    if (mood === 'real') return REAL_GRAINS
    if (mood === 'fantasy') return FANCY_GRAINS
    return heat < 0.5 ? REAL_GRAINS : GRAIN_TYPES
  }
  return GRAIN_TYPES
}

/**
 * Always a new texture (spec 008): a card takes a texture from its column's pool that no card
 * before it in this round shows (nor the card you picked); only if the pool has none left may
 * it repeat one, never the picked card's.
 */
function freshTexture(c: Brush, mood: Mood | undefined, genes: Gene[], r: Rng, heat: number, used: ReadonlySet<string>, picked: string, force = false) {
  if (!force && !genes.some((g) => g.id === 'grainType')) return
  const pool = texturePool(c, mood, r, heat)
  let fresh = pool.filter((t) => !used.has(t))
  if (!fresh.length) fresh = pool.filter((t) => t !== picked)
  if (!fresh.length) return
  if (!fresh.includes(c.grainType as string)) c.grainType = r.pick(fresh)
  if (mood === 'fantasy' && (force || genes.some((g) => g.id === 'grainOn')) && !(ownTextures(c) ?? []).includes(c.grainType as string)) c.grainOn = true
}

/**
 * Mixed textures by column (spec 008). Realistic cards only mix two of the tool's own textures
 * (the Texture material: two real ones); in between mixes now and then; fantasy cards mix more
 * as rounds heat up, anything goes, and on the Texture material at least one half is unreal.
 */
function mixByColumn(c: Brush, mood: Mood | undefined, genes: Gene[], r: Rng, heat: number) {
  const may = (id: string) => genes.some((g) => g.id === id)
  if (!may('mixOn') || !c.grainOn) return
  const own = ownTextures(c)
  const real = own ?? (c.material === 'texture' ? REAL_GRAINS : GRAIN_TYPES)
  const on = mood === 'real' ? 0.15 : mood === 'mid' ? 0.2 + 0.2 * heat : mood === 'fantasy' ? 0.3 + 0.4 * heat : 0.25
  if (r.next() < on) c.mixOn = true
  if (!c.mixOn) return
  let pool: readonly string[] = mood === 'real' ? real : mood === 'fantasy' || heat >= 0.5 ? GRAIN_TYPES : REAL_GRAINS
  if (mood === 'fantasy' && c.material === 'texture' && REAL_GRAINS.includes(c.grainType as string)) pool = FANCY_GRAINS
  if (mood === 'real' && !real.includes(c.grainType as string)) { c.mixOn = false; return }
  pool = pool.filter((t) => t !== c.grainType)
  if (!pool.length) { c.mixOn = false; return }
  if (may('mixType') && !pool.includes(c.mixType as string)) c.mixType = r.pick(pool)
  if (!pool.includes(c.mixType as string)) c.mixOn = false
  if (mood === 'real' && may('mixMode') && c.mixMode === 'collage') c.mixMode = r.pick(['multiply', 'overlay', 'bigsmall', 'inside'])
}

/**
 * Crossing two cards with different textures (+): some children mix the first card's texture
 * with the second's (spec 008).
 */
function crossTextures(c: Brush, parents: Brush[], genes: Gene[], r: Rng) {
  if (parents.length < 2 || !genes.some((g) => g.id === 'mixOn') || !c.grainOn) return
  const other = parents.find((p) => p.grainOn && p.grainType !== c.grainType)
  if (!other || r.next() < 0.4) return
  c.mixOn = true
  c.mixType = other.grainType
  c.mixSeed = other.grainSeed
  if ((c.mixAmount as number) < 0.3) c.mixAmount = 0.5
}

/**
 * The Texture material is all about the texture (spec 008): its tip, colour and motion stay
 * within a third of the way from its start brush (a solid textured stamp), round after round,
 * so the texture always carries the card; the texture explores freely.
 */
function textureFirst(c: Brush, genes: Gene[], r: Rng) {
  if (c.material !== 'texture') return
  const base = materialBrush('texture')
  for (const g of genes) {
    if (g.step === 'grain') continue
    const a = base[g.id], b = c[g.id]
    if (typeof a === 'number' && typeof b === 'number') c[g.id] = clampGene(g, a + (b - a) * 0.35)
    else if (r.next() < 0.65) c[g.id] = a
  }
}

/**
 * Push a brush past what real tools do: a random handful of fantasy traits (only genes the
 * card may vary). `heat` 0..1 sets how many traits and how strong: one mild trait in the
 * first round, two to four full ones once the ramp is done.
 */
function craze(c: Brush, genes: Gene[], r: Rng, heat = 1) {
  const may = new Set(genes.map((g) => g.id))
  const set = (id: string, v: Brush[string]) => { if (may.has(id)) c[id] = v }
  const k = 0.35 + 0.65 * heat // strength of each trait
  const traits = [
    () => { set('colorOn', true); set('hueJitter', (0.05 + r.next() * 0.4) * k); set('satJitter', (0.2 + r.next() * 0.8) * k); set('colorPerTip', true) },
    () => { set('scatter', (0.6 + r.next() * 2.2) * k); set('count', 1 + Math.round((2 + r.int(4)) * k)) },
    () => { set('sizeJitter', (0.3 + r.next() * 0.7) * k); set('angleJitter', (0.3 + r.next() * 0.7) * k); if (heat > 0.5) set('flipXJitter', true) },
    () => { if (heat >= 0.4) set('blendMode', r.pick([...EXOTIC_BLEND])); else set('wetEdges', true) },
    () => { if (heat >= 0.4) set('grainMode', r.pick([...EXOTIC_TEXTURE])); else set('grainDepth', Math.min(1, num(c, 'grainDepth') + 0.3)) },
    () => { set('dualOn', true); set('dualScatter', (0.6 + r.next()) * k); if (heat >= 0.5) set('dualMode', r.pick([...EXOTIC_DUAL])) },
    () => { set('colorOn', true); set('fgbgJitter', (0.4 + r.next() * 0.6) * k); set('briJitter', (0.15 + r.next() * 0.5) * k) },
    () => { set('grainOn', true); set('grainType', r.pick(FANCY_GRAINS)) },
  ]
  const n = heat < 0.25 ? 1 : 2 + r.int(1 + Math.round(heat * 2))
  for (let t = 0; t < n; t++) r.pick(traits)()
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
  // darkening blend modes vanish on dark paper (as in Photoshop)
  { genes: ['blendMode'], fix: (c) => { if (c.blendMode !== 'normal') c.blendMode = 'normal' } },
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
      if (!g || !genes.some((x) => x.id === id) || locks.has(id)) continue
      if (typeof dv !== 'number') c[id] = dv // a switch or a choice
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
      if (c[id] !== 'off' && c[id] !== parents[0][id] && !locks.has(p.gene) && (steps.length === 1 || genes.some((g) => g.id === p.gene))) p.fix(c, r)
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
  const nudge = combineNudges(opts.nudge)
  const out: Brush[] = [{ ...parents[0] }]
  // spec 008: every card shows a texture no card before it shows (unless fine-tuning or kept)
  const picked = parents[0].grainType as string
  const usedTex = new Set<string>([picked])
  const looks = opts.look ? [opts.look(out[0])] : null
  // a parent that barely paints: the new cards grow from a repaired copy (card 0 stays as it is)
  if (looks && opts.look && inkOf(looks[0]) < MIN_INK) {
    const fixed = anchor(repairInk(parents[0], opts.look, MIN_INK, new Set(genes.map((g) => g.id))).b)
    parents = [fixed, ...parents.slice(1)]
  }
  // a card that barely paints is a wasted choice: needs at least 60% of the parent's paint
  const minInk = looks ? Math.max(inkOf(looks[0]) * 0.6, MIN_INK) : 0
  for (let k = 1; k < count; k++) {
    const slot = opts.plan?.[k - 1]
    const slotGenes = slot
      ? (slot.genes ? slot.genes.map((id) => GENE_BY_ID[id]) : slot.steps.flatMap((st) => genesOf(st))).filter((g) => !locks.has(g.id) && !g.fixed)
      : genes
    const slotSteps = slot ? (slot.genes ? [...new Set(slotGenes.map((g) => g.step))] : slot.steps) : steps
    const strength = slot ? slot.strength : opts.explore ? WILD : (opts.fine ? FINE : SPREAD)[(k - 1) % SPREAD.length]
    let best: Brush | null = null
    let bestLook: ArrayLike<number> | undefined
    let bestD = -1
    // a few tries per card; with a look, keep trying (up to 12) while every try is too faint
    // the realistic column is always true to the tool (spec 007): built from the material's grades
    const trueSlot = !!slot?.trueTool && !!MATERIAL_BY_ID[parents[0].material as string]?.grades
    const realIdx = trueSlot ? (opts.plan ?? []).slice(0, k - 1).filter((p) => p.trueTool).length : 0
    for (let tries = 0; tries < 3 || (looks && bestD < 0 && tries < 12); tries++) {
      if (trueSlot) {
        const may = new Set(slotGenes.map((g) => g.id))
        const build = (grade: number) => {
          const c = trueToTool(parents[0].material as string, grade, parents[0])
          // what you keep stays yours, even on a true card (it may then no longer be exactly true)
          const keptSteps = new Set(GENES.filter((g) => !g.fixed && !may.has(g.id)).map((g) => g.step))
          // a fixed setting (size) is never varied: it stays yours only when its part is kept
          for (const g of GENES) if (!may.has(g.id) && (!g.fixed || keptSteps.has(g.step))) c[g.id] = parents[0][g.id]
          for (const id of locks) c[id] = parents[0][id]
          return c
        }
        let c = build(gradeFor(parents[0], realIdx, r))
        let cLook = opts.look?.(c)
        // too faint (a darkening mode on dark paper, a hard grade): plain mode, then the strong end of the grades
        if (cLook && inkOf(cLook) < minInk && may.has('blendMode') && c.blendMode !== 'normal') { c.blendMode = 'normal'; cLook = opts.look!(c) }
        if (cLook && inkOf(cLook) < minInk) {
          const strong = build(1)
          if (may.has('blendMode')) strong.blendMode = c.blendMode
          const sl = opts.look!(strong)
          if (inkOf(sl) > inkOf(cLook)) { c = strong; cLook = sl }
        }
        if (!opts.fine && c.grainOn) { freshTexture(c, 'real', slotGenes, r, 1, usedTex, picked); if (opts.look) cLook = opts.look(c) }
        let d = Math.min(...out.map((o, j) => (looks && cLook ? pixelDistance(looks[j], cLook) : distance(o, c, genes))))
        if (cLook && inkOf(cLook) < minInk) d = -0.5
        if (d > bestD) { best = c; bestD = d; bestLook = cLook }
        continue
      }
      const c = child(parents, slotGenes, strength, nudge, slotSteps, locks, r)
      delete c.grade; delete c.gradeName // only a card built true to the tool carries a grade
      if (slot && !slot.genes) for (const id of ENABLERS[slotSteps.length === 1 ? slotSteps[0] : ''] ?? []) if (!locks.has(id)) c[id] = true
      if (slot?.spice) spice(c, slotGenes, r)
      // realistic cards stay realistic; the other columns may go further as rounds go on
      const heat = slot?.heat ?? 1
      if (slot?.mood === 'real') tame(c, slotGenes)
      else if (slot?.mood === 'mid') tame(c, slotGenes, 0.15 + 0.85 * heat)
      else if (slot?.mood === 'fantasy') { tame(c, slotGenes, 0.35 + 0.65 * heat); craze(c, slotGenes, r, heat) }
      for (const id of slot?.enable ?? []) if (slotGenes.some((g) => g.id === id)) c[id] = true
      anchor(c) // the material's signature always wins: an ink brush stays ink (spec 004)
      if (opts.fine) c.grainType = parents[0].grainType // fine-tuning keeps your texture (spec 008)
      if (!opts.fine && !slot?.keepTexture && !locks.has('grainType')) freshTexture(c, slot?.mood, slotGenes, r, heat, usedTex, picked, !!slot?.newTexture)
      textureFirst(c, slotGenes, r)
      if (!opts.fine && !locks.has('mixOn')) mixByColumn(c, slot?.mood, slotGenes, r, heat)
      crossTextures(c, parents, slotGenes, r)
      const cLook = opts.look?.(c)
      let d = Math.min(...out.map((o, j) => (looks && cLook ? pixelDistance(looks[j], cLook) : distance(o, c, slotGenes))))
      if (opts.lively && cLook) d += liveliness(cLook) * LIVELY_WEIGHT
      if (cLook && inkOf(cLook) < minInk) d = -0.5 // only if every try is this faint
      if (d > bestD) { best = c; bestD = d; bestLook = cLook }
    }
    // still too faint after every try (a faint parent): repair it rather than pass it on
    if (!trueSlot && looks && opts.look && inkOf(bestLook!) < minInk) {
      ({ b: best, look: bestLook } = repairInk(best!, opts.look, minInk, new Set(slotGenes.map((g) => g.id))))
      if (best!.material) { anchor(best!); bestLook = opts.look(best!) }
      // last resort: a small, safe variation of the parent
      for (let t = 0; t < 6 && inkOf(bestLook!) < minInk; t++) {
        const c = anchor(child(parents, slotGenes, 0.15, undefined, slotSteps, locks, r))
        delete c.grade; delete c.gradeName
        const cl = opts.look(c)
        if (inkOf(cl) > inkOf(bestLook!)) { best = c; bestLook = cl }
      }
    }
    if (looks) looks.push(bestLook!)
    // never return a plain copy of a card already shown
    if (!trueSlot && distance(best!, out[0], slotGenes) === 0 && slotGenes.length > 0) {
      const g = r.pick(slotGenes)
      best![g.id] = g.kind === 'bool' ? !best![g.id] : reroll(g, r)
      anchor(best!)
    }
    usedTex.add(best!.grainType as string)
    out.push(best!)
  }
  return out
}

/** Switches a one-step focus turns on, so the card actually shows that part. */
const ENABLERS: Record<string, string[]> = { colour: ['colorOn'] }

/**
 * Wild first rounds: colour and mixing switch on and off at random, so the first rounds
 * show the whole range (spec 003). Only genes the card may vary are touched.
 */
function spice(c: Brush, genes: Gene[], r: Rng) {
  const may = (id: string) => genes.some((g) => g.id === id)
  if (may('colorOn') && r.next() < 0.5) {
    c.colorOn = true
    if (may('hueJitter')) c.hueJitter = r.next() * 0.12
    if (may('briJitter')) c.briJitter = r.next() * 0.35
    if (may('fgbgJitter')) c.fgbgJitter = r.next() * 0.7
  }
  if (may('wetEdges') && r.next() < 0.4) c.wetEdges = true
  if (may('opacity') && r.next() < 0.5) c.opacity = 0.35 + r.next() * 0.5
  if (may('blendMode') && r.next() < 0.4) c.blendMode = r.pick(['multiply', 'darken', 'linearBurn', 'colorBurn'])
}

/** How lively a tiny look is: colour variety and layered mid-tones, scaled by coverage so thin strokes don't win. */
export function liveliness(look: ArrayLike<number>): number {
  const pr = look[0], pg = look[1], pb = look[2]
  let n = 0, maxT = 0
  const s = [0, 0, 0], s2 = [0, 0, 0]
  const tones: number[] = []
  for (let i = 0; i < look.length; i += 3) {
    const t = Math.abs(look[i] - pr) + Math.abs(look[i + 1] - pg) + Math.abs(look[i + 2] - pb)
    if (t < 0.06) continue
    n++
    tones.push(t)
    if (t > maxT) maxT = t
    for (let k = 0; k < 3; k++) { s[k] += look[i + k]; s2[k] += look[i + k] ** 2 }
  }
  if (n < 20) return 0
  const mid = tones.filter((t) => t < maxT * 0.7).length / n
  const sd = [0, 1, 2].reduce((a, k) => a + Math.sqrt(Math.max(0, s2[k] / n - (s[k] / n) ** 2)), 0) / 3
  const coverage = Math.min(1, n / (look.length / 3) / 0.2)
  return (sd * 2 + mid * 0.6) * coverage
}
const LIVELY_WEIGHT = 0.08

/** The parts a card can keep, plus "style": colour and flow together (one palette and mixing). */
export type Anchor = 'style' | 'colour' | 'shape' | 'texture' | 'motion' | 'flow'
const ANCHOR_ASPECTS: Record<Anchor, string[]> = { style: ['colour', 'flow'], colour: ['colour'], shape: ['shape'], texture: ['texture'], motion: ['motion'], flow: ['flow'] }
const ANCHOR_LABEL: Record<Anchor, string> = { style: 'colours & mixing', colour: 'colour', shape: 'shape', texture: 'texture', motion: 'motion', flow: 'flow' }

/**
 * A card that keeps one part mostly changes the parts that bring it to life (spec 003,
 * tuned on the test sheet). Entries are step ids (all their genes) or single gene ids.
 */
export const PARTNER_TABLE: Record<Anchor, string[]> = {
  style: ['tip', 'grain', 'breakup', 'stroke'],
  colour: ['flow', 'grainMode', 'grainDepth', 'dualMode'],
  shape: ['grain', 'breakup', 'stroke', 'motion'],
  texture: ['tip', 'grainMode', 'grainDepth', 'grainScale'],
  motion: ['colour', 'scatter', 'count', 'scatterControl', 'fgbgControl'],
  flow: ['colour', 'tip'],
}

/** Rounds from a material that are all wild, before per-card experiments start. */
export const WILD_ROUNDS = 3

const STEP_SET = new Set<string>(['tip', 'grain', 'breakup', 'stroke', 'motion', 'colour', 'flow'])
const genesIn = (list: string[]) => list.flatMap((x) => (STEP_SET.has(x) ? genesOf(x as StepId).map((g) => g.id) : [x]))
const aspectGenes = (ids: readonly string[]) => ASPECTS.filter((a) => ids.includes(a.id)).flatMap((a) => a.steps).flatMap((st) => genesOf(st)).map((g) => g.id)

/** What a card changes, in plain words, from the genes it actually varies. */
function says(vary: string[]): string {
  const words: string[] = []
  for (const a of ASPECTS) {
    const all = a.steps.flatMap((st) => genesOf(st)).map((g) => g.id)
    const own = vary.filter((g) => all.includes(g))
    if (!own.length) continue
    if (a.id === 'flow') words.push('mixing')
    else if (a.id === 'texture' && own.length <= 4) words.push('texture mode')
    else if (a.id === 'motion' && own.length < all.length / 2) words.push('scatter')
    else words.push(a.label.toLowerCase())
  }
  return 'new ' + words.join(' + ')
}

export type ExploreOptions = {
  look?: BreedOptions['look']
  nudge?: string | readonly string[]
  /** How many rounds since the material (the depth in the history tree); the first ones are all wild. */
  depth?: number
  /** Aspects found special in a ♥ card: kept on every card except the close one. */
  heart?: readonly string[]
  /** Prefer lively cards (default on). */
  lively?: boolean
  /** "Work on": aspects every card must change, strongly; everything else stays as your brush. */
  work?: readonly string[]
}

/**
 * One Explore round, where every card is its own experiment (spec 003). The first
 * WILD_ROUNDS rounds are all wild. After that: one close card, then cards that each keep
 * one part of your brush and change its partners (the tag says which), then wild cards.
 * Parts the user keeps never change; ♥ parts change only on the close card.
 * Returns the nine brushes and a tag per card (null for card 0, your brush).
 */
export function exploreRound(parents: Brush[], kept: readonly string[], seed: number, opts: ExploreOptions = {}): { brushes: Brush[]; tags: (string | null)[] } {
  const r = rng(seed ^ 0x5bd1e995)
  const heart = (opts.heart ?? []).filter((a) => !kept.includes(a))
  const userFixed = new Set(aspectGenes(kept))
  const fixed = new Set(aspectGenes([...kept, ...heart]))
  const allFree = ALL_STEPS.flatMap((st) => genesOf(st)).map((g) => g.id).filter((g) => !userFixed.has(g))
  const free = allFree.filter((g) => !fixed.has(g))
  if (allFree.length === 0) return { brushes: [{ ...parents[0] }], tags: [null] }
  const plan: PlanSlot[] = []
  const tags: string[] = []
  // Work on: every card changes the chosen parts (a new character in each), nothing else
  // details (spread, jitter) may be worked on even inside a kept part; whole parts only when not kept
  const work = (opts.work ?? []).filter((a) => DETAIL_ASPECTS.some((d) => d.id === a) || (!kept.includes(a) && !heart.includes(a)))
  const workGenes = workGenesOf(work).filter((g) => !GENE_BY_ID[g].fixed)
  if (workGenes.length) {
    const label = 'New ' + WORK_ASPECTS.filter((a) => work.includes(a.id)).map((a) => a.label.toLowerCase()).join(' + ')
    plan.push({ steps: [], genes: workGenes, strength: 0.4 }); tags.push(`Slightly ${label.toLowerCase()}`)
    while (plan.length < 8) { plan.push({ steps: [], genes: workGenes, strength: WILD, spice: (opts.depth ?? WILD_ROUNDS) < WILD_ROUNDS }); tags.push(label) }
    const heat = Math.min(1, (opts.depth ?? RAMP_ROUNDS) / RAMP_ROUNDS)
    MOODS.forEach((m, k) => { plan[k].mood = m; plan[k].heat = heat })
    const brushes = breed(parents, { step: [...new Set(workGenes.map((g) => GENE_BY_ID[g].step))], plan, look: opts.look, nudge: opts.nudge, lively: opts.lively ?? true }, seed)
    return placeByFantasy(brushes, [null, ...tags])
  }
  const wild = (tag: string) => { plan.push({ steps: [], genes: free.length ? free : allFree, strength: WILD, spice: true }); tags.push(tag) }
  // a material with grades gets two true-to-the-tool cards in front (spec 007): six slots for the rest
  const slots = MATERIAL_BY_ID[parents[0].material as string]?.grades ? 6 : 8
  if ((opts.depth ?? WILD_ROUNDS) < WILD_ROUNDS && heart.length === 0) {
    while (plan.length < slots) wild('All new')
  } else {
    plan.push({ steps: [], genes: heart.length ? allFree : free.length ? free : allFree, strength: 0.25, keepTexture: true })
    tags.push(heart.length ? 'Closer to ♥' : 'A little different')
    // per-card experiments; "style" (colour + flow) first, it gave the user's favourite rounds
    const rest: Anchor[] = (['colour', 'shape', 'texture', 'motion', 'flow'] as Anchor[]).sort(() => r.next() - 0.5)
    for (const a of ['style', ...rest] as Anchor[]) {
      if (plan.length >= slots - 2) break
      const vary = genesIn(PARTNER_TABLE[a]).filter((g) => !fixed.has(g) && !GENE_BY_ID[g].fixed)
      // a card whose anchor is entirely free still keeps it; skip if nothing would change
      if (vary.length === 0) continue
      const enable = vary.includes('colorOn') && a !== 'style' && a !== 'colour' ? ['colorOn'] : []
      // spec 008: an experiment card gets a new texture too, unless texture is what it keeps
      plan.push({ steps: [], genes: vary, strength: WILD, enable, newTexture: a !== 'texture' && free.includes('grainType') })
      tags.push(`Your ${ANCHOR_LABEL[a]} · ${says(vary)}`)
    }
    while (plan.length < slots) wild(heart.length ? 'New around ♥' : 'All new')
  }
  // two cards lean realistic, three stay in between, three go fantasy (spread over the plan)
  const heat = Math.min(1, (opts.depth ?? RAMP_ROUNDS) / RAMP_ROUNDS)
  // two cards true to the tool lead the round (spec 007): they fill the realistic column
  if (slots < 8) {
    const mine = free.length ? free : allFree
    plan.unshift({ steps: [], genes: mine, strength: 0, trueTool: true }, { steps: [], genes: mine, strength: 0, trueTool: true })
    tags.unshift('True to the tool', 'True to the tool')
  }
  MOODS.forEach((m, k) => { if (plan[k]) { plan[k].mood = m; plan[k].heat = heat } })
  const brushes = breed(parents, { step: ALL_STEPS.filter((st) => genesOf(st).some((g) => allFree.includes(g.id))), plan, look: opts.look, nudge: opts.nudge, lively: opts.lively ?? true }, seed)
  return placeByFantasy(brushes, [null, ...tags])
}

/** Moods for the eight new cards, in plan order (close card first, wild ones last). */
const MOODS: Mood[] = ['real', 'real', 'mid', 'mid', 'mid', 'fantasy', 'fantasy', 'fantasy']

/**
 * Grid positions (row by row, 3 columns) from realistic to fantasy: your brush stays
 * top-left; the left column gets the two most realistic cards, the right column the
 * three most fantastic.
 */
export const COLUMN_ORDER = [3, 6, 1, 4, 7, 2, 5, 8]

/** Put the eight new cards into the grid so they run from realistic (left) to fantasy (right). */
export function placeByFantasy(brushes: Brush[], tags: (string | null)[]): { brushes: Brush[]; tags: (string | null)[] } {
  if (brushes.length !== 9) return { brushes, tags }
  // true-to-the-tool cards always sit in the realistic (left) column; a texture that isn't the
  // tool's own (or, for the Texture material, an unreal one) never does
  const order = brushes.slice(1).map((b, k) => ({ b, t: tags[k + 1], f: fantasyScore(b) + (foreignTexture(b) || unrealTexture(b) ? 2 : 0) - (typeof b.grade === 'number' ? 100 : 0) })).sort((a, b) => a.f - b.f)
  const outB = [brushes[0]], outT: (string | null)[] = [tags[0]]
  order.forEach((x, k) => { outB[COLUMN_ORDER[k]] = x.b; outT[COLUMN_ORDER[k]] = x.t })
  return { brushes: outB, tags: outT }
}

/**
 * ♥: what makes a card special. Each aspect is set back to the parent's version, one at a
 * time; the aspects whose loss changes the tiny look most are what's special.
 * Returns every aspect with its score (biggest first) and the special ones.
 */
export function findSpecial(card: Brush, parent: Brush, look: (b: Brush) => ArrayLike<number>): { scores: { aspect: string; score: number }[]; special: string[] } {
  const base = look(card)
  const scores = ASPECTS.map((a) => {
    const c = { ...card }
    for (const st of a.steps) for (const g of genesOf(st)) c[g.id] = parent[g.id]
    return { aspect: a.id, score: pixelDistance(base, look(c)) }
  }).sort((x, y) => y.score - x.score)
  const top = scores[0].score
  // even small differences count (a card from a Fine-tune round): the biggest ones are what you saw
  const special = top <= 0 ? [] : scores.filter((x) => x.score > 0 && x.score >= top * 0.5).map((x) => x.aspect)
  return { scores, special }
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
