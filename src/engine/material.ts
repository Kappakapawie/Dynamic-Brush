/**
 * Materials (spec 004): the real tools you start from. Each has base settings and a
 * signature: the settings that make the tool what it is, each with a narrow band. Every
 * card is anchored to its material's signature, so an ink brush stays ink while texture,
 * pattern, colour and spread explore around it.
 *
 * Signatures follow how the real tools behave: ink lines vary in width with pressure and
 * stay crisp and solid; pencil and charcoal show the paper's tooth (charcoal soft and dark,
 * pencil hard and fine); chalk is dry, broken and follows the stroke; dry brush skims the
 * paper so it shows through, with bristle streaks; gouache is opaque, matte and crisp;
 * watercolour is transparent with wet edges; spray is a soft scattered build-up of dots; oil
 * is thick and opaque and blends wet-into-wet with the paint under it (spec 005).
 */
import { type Brush, clampGene, defaultBrush, GENE_BY_ID, type GeneValue } from './brush'

/** A band: [min, max] for numbers, the allowed values for choices, the value for switches. */
export type Band = readonly [number, number] | readonly string[] | boolean

export type Material = {
  id: string; name: string; genes: Partial<Brush>; signature: Record<string, Band>; hint: string
  /** The tool's own, realistic textures: the left (realistic) cards use these; the right ones explore others. */
  textures?: readonly string[]
}

export const MATERIALS: Material[] = [
  {
    id: 'ink', name: 'Ink', hint: 'Crisp, solid lines whose width follows your pressure',
    textures: ['paper', 'coldpress', 'laid', 'handmade'],
    genes: { tipForm: 'round', tipHardness: 0.92, tipRoughness: 0.05, spacing: 0.06, sizeControl: 'pressure', flow: 1, opacity: 1 },
    signature: {
      tipForm: ['round'], tipHardness: [0.85, 1], tipRoughness: [0, 0.15], tipPorosity: [0, 0.1],
      flow: [0.9, 1], opacity: [0.9, 1], sizeControl: ['pressure'], wetEdges: false,
      scatter: [0, 0.1], count: [1, 1], spacing: [0.02, 0.12], dualOn: false, angleJitter: [0, 0.1], wetness: [0, 0],
      opacityControl: ['off'], opacityJitter: [0, 0.1], flowJitter: [0, 0.1],
    },
  },
  {
    id: 'pencil', name: 'Pencil', hint: 'A hard, fine point that shows the paper tooth and darkens with pressure',
    textures: ['paper', 'coldpress', 'laid', 'handmade', 'wrinkled'],
    genes: {
      tipForm: 'grainy', tipHardness: 0.85, tipRoughness: 0.15, tipPorosity: 0.15, tipDetail: 7, spacing: 0.08, size: 8,
      grainOn: true, grainType: 'paper', grainMode: 'height', grainDepth: 0.8, opacityControl: 'pressure', flow: 0.8,
    },
    signature: {
      tipForm: ['grainy'], tipHardness: [0.75, 0.95], grainOn: true, grainDepth: [0.5, 1],
      opacityControl: ['pressure'], scatter: [0, 0.1], count: [1, 1], wetEdges: false, spacing: [0.02, 0.2], wetness: [0, 0],
    },
  },
  {
    id: 'charcoal', name: 'Charcoal', hint: 'Soft, dark and grainy; deep paper texture, darker with pressure',
    textures: ['paper', 'coldpress', 'handmade', 'laid', 'cardboard'],
    genes: {
      tipForm: 'grainy', tipHardness: 0.5, tipRoughness: 0.6, tipPorosity: 0.4, spacing: 0.1, angleJitter: 0.3,
      grainOn: true, grainType: 'paper', grainMode: 'height', grainDepth: 0.7, opacityControl: 'pressure', flow: 0.7,
    },
    signature: {
      tipForm: ['grainy', 'torn'], tipHardness: [0.3, 0.6], tipRoughness: [0.4, 0.8], grainOn: true,
      grainDepth: [0.5, 1], opacityControl: ['pressure'], wetEdges: false, scatter: [0, 0.25], count: [1, 2], wetness: [0, 0],
    },
  },
  {
    id: 'chalk', name: 'Chalk', hint: 'Dry and broken, catching the paper; the mark turns with your stroke',
    textures: ['concrete', 'plaster', 'asphalt', 'stone', 'paper'],
    genes: {
      tipForm: 'torn', tipHardness: 0.6, tipRoughness: 0.7, tipPorosity: 0.5, spacing: 0.15, roundness: 0.7,
      grainOn: true, grainType: 'concrete', grainMode: 'subtract', grainDepth: 0.6, angleControl: 'direction',
    },
    signature: {
      tipForm: ['torn'], tipRoughness: [0.5, 0.9], tipPorosity: [0.3, 0.7], grainOn: true,
      angleControl: ['direction'], wetEdges: false, scatter: [0, 0.4], count: [1, 2], wetness: [0, 0],
    },
  },
  {
    id: 'drybrush', name: 'Dry brush', hint: 'Bristle streaks that skim the paper so it shows through',
    textures: ['fibre', 'canvas', 'linen', 'paper', 'coldpress'],
    genes: {
      tipForm: 'bristly', tipHardness: 0.8, tipRoughness: 0.5, tipPorosity: 0.35, roundness: 0.5, spacing: 0.05, angleControl: 'direction',
      grainOn: true, grainType: 'fibre', grainMode: 'linearHeight', grainDepth: 0.5, opacityControl: 'pressure',
    },
    signature: {
      tipForm: ['bristly'], roundness: [0.3, 0.7], angleControl: ['direction'], grainOn: true,
      grainDepth: [0.4, 1], tipPorosity: [0.3, 1], wetEdges: false, scatter: [0, 0.3], wetness: [0, 0],
    },
  },
  {
    id: 'gouache', name: 'Gouache', hint: 'Opaque, matte paint with crisp edges',
    textures: ['canvas', 'paper', 'coldpress', 'handmade', 'linen'],
    genes: {
      tipForm: 'splotch', tipHardness: 0.65, tipRoughness: 0.3, spacing: 0.08, flow: 0.65,
      grainOn: true, grainType: 'canvas', grainMode: 'multiply', grainDepth: 0.3, colorOn: true, briJitter: 0.08, opacity: 0.95,
    },
    signature: {
      tipForm: ['splotch', 'round'], tipHardness: [0.5, 0.8], opacity: [0.85, 1], flow: [0.5, 0.85], wetEdges: false, scatter: [0, 0.15], dualOn: false, wetness: [0, 0.5],
    },
  },
  {
    id: 'watercolour', name: 'Watercolour', hint: 'Transparent washes that build up in layers, with wet edges',
    textures: ['wash', 'wetinwet', 'backrun', 'tideline', 'pigment', 'salt'],
    genes: {
      tipForm: 'splotch', tipHardness: 0.25, tipRoughness: 0.4, spacing: 0.06, flow: 0.35, wetEdges: true, size: 40,
      grainOn: true, grainType: 'wetinwet', grainMode: 'multiply', grainDepth: 0.5, grainScale: 1.6, grainEachTip: false,
      colorOn: true, fgbgJitter: 0.3, colorPerTip: false,
      granulation: 0.35, blooms: 0.4, bleed: 0.4,
    },
    signature: {
      tipForm: ['splotch'], tipHardness: [0, 0.4], flow: [0.2, 0.45], opacity: [0.3, 0.85], wetEdges: true, scatter: [0, 0.15], dualOn: false, wetness: [0, 0.8],
      granulation: [0.2, 1], blooms: [0, 0.8], bleed: [0.2, 1],
      // wet looks are smooth (decisions 0024-0026): no paper grain or noise, only the watercolour wash textures
      grainOn: true, grainMode: ['multiply'],
      grainDepth: [0.3, 0.75], grainScale: [0.8, 2.5], grainEachTip: false, noise: false,
    },
  },
  {
    id: 'marker', name: 'Marker', hint: 'Alcohol marker: see-through, even colour that darkens where strokes overlap',
    textures: ['paper', 'laid', 'coldpress'],
    genes: {
      tipForm: 'round', tipHardness: 0.92, tipRoughness: 0.05, roundness: 0.45, angle: 35, spacing: 0.03, size: 26,
      sizeControl: 'off', flow: 1, opacity: 0.6, blendMode: 'multiply', pooling: 0.6, bleed: 0.12,
    },
    signature: {
      tipForm: ['round'], tipHardness: [0.8, 1], tipRoughness: [0, 0.15], tipPorosity: [0, 0.05], roundness: [0.25, 1],
      angleControl: ['off'], angleJitter: [0, 0.05], sizeControl: ['off'], sizeJitter: [0, 0.05], opacityControl: ['off'], flowControl: ['off'],
      flow: [0.9, 1], opacity: [0.45, 0.8], blendMode: ['multiply', 'screen'], buildUp: false, opacityJitter: [0, 0], flowJitter: [0, 0],
      scatter: [0, 0], count: [1, 1], spacing: [0.02, 0.06], dualOn: false, colorOn: false, wetEdges: false, wetness: [0, 0],
      pooling: [0.3, 1], bleed: [0, 0.3], grainDepth: [0, 0.25],
    },
  },
  {
    id: 'spray', name: 'Spray', hint: 'A soft, scattered build-up of fine dots',
    textures: ['concrete', 'brick', 'plaster', 'asphalt', 'cardboard'],
    genes: {
      tipForm: 'grainy', tipHardness: 0.2, tipPorosity: 0.8, tipDetail: 6, spacing: 0.25, scatter: 1.2, bothAxes: true, count: 3,
      sizeJitter: 0.5, flow: 0.4, buildUp: true, sizeControl: 'off', flowControl: 'pressure',
    },
    signature: {
      tipHardness: [0, 0.3], tipPorosity: [0.6, 1], scatter: [0.8, 3], bothAxes: true, count: [2, 6], buildUp: true, flow: [0.05, 0.5],
      scatterControl: ['off', 'pressure', 'tilt'], wetEdges: false, wetness: [0, 0],
    },
  },
  {
    id: 'oil', name: 'Oil', hint: 'Thick, opaque paint that blends wet-into-wet with the colours under it',
    textures: ['canvas', 'linen', 'burlap'],
    genes: {
      tipForm: 'bristly', tipHardness: 0.75, tipRoughness: 0.4, tipPorosity: 0.15, roundness: 0.6, spacing: 0.05, size: 34,
      angleControl: 'direction', grainOn: true, grainType: 'canvas', grainMode: 'multiply', grainDepth: 0.1, flow: 0.9, opacity: 1, wetness: 0.7,
    },
    signature: {
      tipForm: ['bristly', 'splotch', 'round'], wetness: [0.35, 1], opacity: [0.85, 1], wetEdges: false,
      grainDepth: [0, 0.15], noise: false, // wet paint: at most a faint canvas weave (decision 0024)
    },
  },
  {
    id: 'texture', name: 'Texture', hint: 'A strong texture: bark, stone, fabric, patterns and many more',
    genes: {
      tipForm: 'torn', tipHardness: 0.7, tipRoughness: 0.5, spacing: 0.08, size: 40,
      grainOn: true, grainType: 'bark', grainMode: 'subtract', grainDepth: 0.85, grainScale: 1.4, opacityControl: 'pressure', flow: 0.8,
    },
    signature: { grainOn: true, grainDepth: [0.6, 1], wetness: [0, 0] },
  },
]

/** The real-media effects (spec 006): materials that don't explore them keep them at 0. */
export const MEDIA_GENES = ['granulation', 'blooms', 'bleed', 'pooling'] as const
for (const m of MATERIALS) for (const id of MEDIA_GENES) m.signature[id] ??= [0, 0]

export const MATERIAL_BY_ID: Record<string, Material> = Object.fromEntries(MATERIALS.map((m) => [m.id, m]))

/** Old start brushes that are now textures of the Texture material. */
const RENAMED: Record<string, { material: string; genes: Partial<Brush> }> = {
  bark: { material: 'texture', genes: { grainType: 'bark' } },
  stone: { material: 'texture', genes: { grainType: 'stone', tipForm: 'splotch', grainMode: 'multiply' } },
  crosshatch: { material: 'texture', genes: { grainType: 'crosshatch', tipForm: 'round', grainMode: 'height', grainScale: 0.8 } },
}

/** The material's own realistic textures, or undefined (Texture explores them all). */
export function ownTextures(b: Brush): readonly string[] | undefined {
  return typeof b.material === 'string' ? MATERIAL_BY_ID[b.material]?.textures : undefined
}

/** The starting brush of a material (anchored, so it lies inside its own signature). */
export function materialBrush(id: string): Brush {
  const old = RENAMED[id]
  const m = MATERIAL_BY_ID[old?.material ?? id] ?? MATERIALS[0]
  return anchor({ ...defaultBrush(), ...m.genes, ...(old?.genes ?? {}), material: m.id } as Brush)
}

/** Deterministic 0..1 from a value, so folding a value into its band still varies. */
const frac = (x: number) => { const s = Math.sin(x * 12.9898 + 4.1414) * 43758.5453; return s - Math.floor(s) }

/** Bring one value inside a band. Numbers just outside fold back inside (not onto the edge). */
function intoBand(id: string, v: GeneValue, band: Band): GeneValue {
  const g = GENE_BY_ID[id]
  if (typeof band === 'boolean') return band
  if (typeof band[0] === 'number') {
    const [lo, hi] = band as readonly [number, number]
    const x = v as number
    if (x >= lo && x <= hi) return x
    const w = hi - lo
    if (w <= 0) return clampGene(g, lo)
    const over = x < lo ? lo - x : x - hi // how far out: fold that far back in, wrapping inside the band
    const back = over % w || frac(x) * w
    return clampGene(g, x < lo ? lo + back : hi - back)
  }
  const allowed = band as readonly string[]
  return allowed.includes(v as string) ? v : allowed[Math.floor(frac(String(v).length + allowed.length) * allowed.length)]
}

/** Every signature setting of the brush's material inside its band; other settings untouched. */
export function anchor(b: Brush, materialId = b.material as string | undefined): Brush {
  const m = materialId ? MATERIAL_BY_ID[materialId] : undefined
  if (!m) return b
  for (const [id, band] of Object.entries(m.signature)) b[id] = intoBand(id, b[id], band)
  b.material = m.id
  return b
}

/** Is every signature setting inside its band? */
export function inSignature(b: Brush, materialId = b.material as string): boolean {
  const m = MATERIAL_BY_ID[materialId]
  if (!m) return true
  return Object.entries(m.signature).every(([id, band]) => intoBand(id, b[id], band) === b[id])
}

/**
 * Become another material: keep everything you bred, take the new material's signature
 * (its own starting values for those settings).
 */
export function become(b: Brush, materialId: string): Brush {
  const m = MATERIAL_BY_ID[materialId]
  if (!m) return b
  const base = materialBrush(materialId)
  const out: Brush = { ...b, material: m.id }
  for (const id of Object.keys(m.signature)) out[id] = base[id]
  return anchor(out)
}

/** The material a brush belongs to; a brush without one (saved before spec 004) gets the closest. */
export function materialOf(b: Brush): string {
  if (typeof b.material === 'string' && MATERIAL_BY_ID[b.material]) return b.material
  let best = MATERIALS[0].id, bestOut = Infinity
  for (const m of MATERIALS) {
    let out = 0
    for (const [id, band] of Object.entries(m.signature)) if (intoBand(id, b[id], band) !== b[id]) out++
    const score = out / Object.keys(m.signature).length
    if (score < bestOut) { bestOut = score; best = m.id }
  }
  return best
}
