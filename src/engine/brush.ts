/**
 * The brush genome. A brush is a flat record of genes; each gene belongs to one step
 * and maps to a Photoshop Brush Settings value (see `ps` notes), so every bred brush
 * can be rebuilt in Photoshop (decision 0004).
 */

export type StepId = 'tip' | 'grain' | 'breakup' | 'stroke' | 'motion' | 'colour' | 'flow'

export const STEPS: { id: StepId; name: string; blurb: string }[] = [
  { id: 'tip', name: 'Tip', blurb: 'The shape and edge of the mark' },
  { id: 'grain', name: 'Grain', blurb: 'Texture inside the stroke' },
  { id: 'breakup', name: 'Break-up', blurb: 'A second tip that cuts into the first' },
  { id: 'stroke', name: 'Stroke', blurb: 'Spacing, jitter and scatter' },
  { id: 'motion', name: 'Motion', blurb: 'What pressure, tilt, fade and direction do' },
  { id: 'colour', name: 'Colour', blurb: 'How colour varies along the stroke' },
  { id: 'flow', name: 'Flow & overlap', blurb: 'Opacity, flow, wet edges and blending' },
]

export const TIP_FORMS = ['round', 'ellipse', 'torn', 'bristly', 'grainy', 'splotch'] as const
export const GRAIN_TYPES = [
  'paper', 'watercolour', 'canvas', 'burlap', 'cardboard', 'bark', 'wood', 'stone', 'concrete',
  'sand', 'cracked', 'crosshatch', 'hatching', 'stipple', 'sponge', 'fibre',
] as const

/** Plain names for the card labels. */
export const GRAIN_NAMES: Record<string, string> = {
  paper: 'paper', watercolour: 'watercolour paper', canvas: 'canvas', burlap: 'burlap', cardboard: 'cardboard',
  bark: 'tree bark', wood: 'wood grain', stone: 'stone', concrete: 'concrete', sand: 'sand', cracked: 'cracked earth',
  crosshatch: 'crosshatch', hatching: 'hatching', stipple: 'stipple', sponge: 'sponge', fibre: 'fibre',
}
const TIP_NAMES: Record<string, string> = { round: 'Round', ellipse: 'Oval', torn: 'Torn', bristly: 'Bristle', grainy: 'Grainy', splotch: 'Blotchy' }

/** A short plain-language description of a brush, for the card label. */
export function describe(b: Brush): string {
  const parts = [`${TIP_NAMES[b.tipForm as string] ?? 'Custom'} tip`]
  if (b.grainOn) parts.push(`${GRAIN_NAMES[b.grainType as string] ?? 'textured'} texture`)
  const traits: string[] = []
  if (b.dualOn) traits.push('broken edges')
  if ((b.scatter as number) > 0.5 || (b.count as number) > 2) traits.push('scattered')
  if ((b.spacing as number) > 0.6) traits.push('dotted')
  if (b.wetEdges) traits.push('wet edges')
  if (b.colorOn && ((b.hueJitter as number) > 0.02 || (b.fgbgJitter as number) > 0.2 || (b.briJitter as number) > 0.1)) traits.push('colour shifts')
  if ([b.sizeControl, b.opacityControl, b.flowControl].includes('fade')) traits.push('fades out')
  if (b.angleControl === 'direction' && (b.roundness as number) < 0.7) traits.push('calligraphic')
  return [...parts, ...traits.slice(0, 2)].join(' · ')
}
export const TEXTURE_MODES = [
  'multiply', 'subtract', 'darken', 'overlay', 'colorDodge',
  'colorBurn', 'linearBurn', 'hardMix', 'height', 'linearHeight',
] as const
export const DUAL_MODES = [
  'multiply', 'darken', 'overlay', 'colorDodge', 'colorBurn', 'linearBurn', 'hardMix', 'linearHeight',
] as const
export const CONTROLS = ['off', 'fade', 'pressure', 'tilt'] as const
export const ANGLE_CONTROLS = ['off', 'fade', 'pressure', 'tilt', 'initialDirection', 'direction'] as const
export const BLEND_MODES = ['normal', 'multiply', 'darken', 'colorBurn', 'linearBurn'] as const

export type GeneValue = number | boolean | string

export type Gene = {
  id: string
  step: StepId
  label: string
  kind: 'num' | 'int' | 'bool' | 'enum' | 'seed'
  min?: number
  max?: number
  options?: readonly string[]
  default: GeneValue
  /** Not bred (chosen by the user when testing), e.g. size. */
  fixed?: boolean
}

const num = (id: string, step: StepId, label: string, min: number, max: number, def: number): Gene =>
  ({ id, step, label, kind: 'num', min, max, default: def })
const int = (id: string, step: StepId, label: string, min: number, max: number, def: number): Gene =>
  ({ id, step, label, kind: 'int', min, max, default: def })
const bool = (id: string, step: StepId, label: string, def: boolean): Gene =>
  ({ id, step, label, kind: 'bool', default: def })
const choice = (id: string, step: StepId, label: string, options: readonly string[], def: string): Gene =>
  ({ id, step, label, kind: 'enum', options, default: def })
const seed = (id: string, step: StepId, label: string): Gene =>
  ({ id, step, label, kind: 'seed', min: 0, max: 99999, default: 1 })

export const GENES: Gene[] = [
  // 1. Tip (Brush Tip Shape; the tip image is generated from these)
  choice('tipForm', 'tip', 'Tip form', TIP_FORMS, 'round'),
  num('tipHardness', 'tip', 'Edge hardness', 0, 1, 0.7),
  num('tipRoughness', 'tip', 'Edge roughness', 0, 1, 0.2),
  num('tipPorosity', 'tip', 'Holes', 0, 1, 0),
  num('tipDetail', 'tip', 'Texture detail', 1, 8, 3),
  seed('tipSeed', 'tip', 'Tip variation'),
  num('angle', 'tip', 'Angle', -180, 180, 0), // ps: Angl
  num('roundness', 'tip', 'Roundness', 0.15, 1, 1), // ps: Rndn
  bool('flipX', 'tip', 'Flip X', false),
  bool('flipY', 'tip', 'Flip Y', false),
  { ...num('size', 'tip', 'Size', 2, 300, 30), fixed: true }, // ps: Dmtr (px)

  // 2. Grain (Texture + Noise)
  bool('grainOn', 'grain', 'Grain on', false), // ps: useTexture
  choice('grainType', 'grain', 'Grain type', GRAIN_TYPES, 'paper'),
  num('grainScale', 'grain', 'Grain scale', 0.25, 3, 1), // ps: textureScale
  seed('grainSeed', 'grain', 'Grain variation'),
  bool('grainInvert', 'grain', 'Invert grain', false),
  num('grainBrightness', 'grain', 'Grain brightness', -0.6, 0.6, 0),
  num('grainContrast', 'grain', 'Grain contrast', -0.5, 1, 0),
  bool('grainEachTip', 'grain', 'Texture each tip', false),
  choice('grainMode', 'grain', 'Texture mode', TEXTURE_MODES, 'multiply'),
  num('grainDepth', 'grain', 'Depth', 0, 1, 0.6),
  num('grainMinDepth', 'grain', 'Minimum depth', 0, 1, 0.3),
  num('grainDepthJitter', 'grain', 'Depth jitter', 0, 1, 0),
  bool('noise', 'grain', 'Noise', false), // ps: Nose

  // 3. Break-up (Dual Brush)
  bool('dualOn', 'breakup', 'Break-up on', false), // ps: useDualBrush
  choice('dualForm', 'breakup', 'Second tip form', TIP_FORMS, 'grainy'),
  seed('dualSeed', 'breakup', 'Second tip variation'),
  num('dualRoughness', 'breakup', 'Second tip roughness', 0, 1, 0.5),
  choice('dualMode', 'breakup', 'Break-up mode', DUAL_MODES, 'multiply'),
  num('dualSize', 'breakup', 'Second tip size', 0.2, 2, 0.6),
  num('dualSpacing', 'breakup', 'Second tip spacing', 0.05, 1, 0.25),
  num('dualScatter', 'breakup', 'Second tip scatter', 0, 2, 0.5),
  bool('dualBothAxes', 'breakup', 'Scatter both axes', true),
  int('dualCount', 'breakup', 'Second tip count', 1, 4, 1),

  // 4. Stroke (Spacing, Shape Dynamics jitter, Scattering)
  num('spacing', 'stroke', 'Spacing', 0.02, 1.5, 0.12), // ps: Spcn / 100
  num('sizeJitter', 'stroke', 'Size jitter', 0, 1, 0),
  num('minDiameter', 'stroke', 'Minimum size', 0, 1, 0.25), // ps: minimumDiameter
  num('angleJitter', 'stroke', 'Angle jitter', 0, 1, 0),
  num('roundJitter', 'stroke', 'Roundness jitter', 0, 1, 0),
  num('minRoundness', 'stroke', 'Minimum roundness', 0.05, 1, 0.25),
  bool('flipXJitter', 'stroke', 'Flip X jitter', false),
  bool('flipYJitter', 'stroke', 'Flip Y jitter', false),
  num('scatter', 'stroke', 'Scatter', 0, 3, 0), // ps: Scatter %/100
  bool('bothAxes', 'stroke', 'Scatter both axes', false),
  int('count', 'stroke', 'Count', 1, 6, 1), // ps: Cnt
  num('countJitter', 'stroke', 'Count jitter', 0, 1, 0),

  // 5. Motion (controls: Off / Fade / Pen Pressure / Pen Tilt / Direction)
  choice('sizeControl', 'motion', 'Size follows', CONTROLS, 'pressure'),
  choice('angleControl', 'motion', 'Angle follows', ANGLE_CONTROLS, 'off'),
  choice('roundControl', 'motion', 'Roundness follows', CONTROLS, 'off'),
  choice('scatterControl', 'motion', 'Scatter follows', CONTROLS, 'off'),
  choice('opacityControl', 'motion', 'Opacity follows', CONTROLS, 'off'),
  choice('flowControl', 'motion', 'Flow follows', CONTROLS, 'off'),
  int('fadeSteps', 'motion', 'Fade length', 5, 200, 40), // ps: fStp
  num('tiltScale', 'motion', 'Tilt scale', 0, 2, 2), // ps: tiltScale %/100
  num('smoothing', 'motion', 'Smoothing', 0, 1, 0.1),
  bool('buildUp', 'motion', 'Build-up', false), // ps: Rpt

  // 6. Colour (Color Dynamics)
  bool('colorOn', 'colour', 'Colour variation on', false), // ps: useColorDynamics
  bool('colorPerTip', 'colour', 'Apply per tip', true),
  num('fgbgJitter', 'colour', 'Foreground/background mix', 0, 1, 0),
  choice('fgbgControl', 'colour', 'Mix follows', CONTROLS, 'off'),
  num('hueJitter', 'colour', 'Hue jitter', 0, 0.5, 0),
  num('satJitter', 'colour', 'Saturation jitter', 0, 1, 0),
  num('briJitter', 'colour', 'Brightness jitter', 0, 1, 0),
  num('purity', 'colour', 'Purity', -1, 1, 0),

  // 7. Flow & overlap (Transfer, Wet Edges, tool options)
  num('opacity', 'flow', 'Opacity', 0.1, 1, 1),
  num('flow', 'flow', 'Flow', 0.05, 1, 0.9),
  num('opacityJitter', 'flow', 'Opacity jitter', 0, 1, 0),
  num('flowJitter', 'flow', 'Flow jitter', 0, 1, 0),
  bool('wetEdges', 'flow', 'Wet edges', false), // ps: Wtdg
  choice('blendMode', 'flow', 'Blend mode', BLEND_MODES, 'normal'),
]

export const GENE_BY_ID: Record<string, Gene> = Object.fromEntries(GENES.map((g) => [g.id, g]))

export function genesOf(step: StepId): Gene[] {
  return GENES.filter((g) => g.step === step && !g.fixed)
}

/** Brush settings keyed by gene id. */
export type Brush = Record<string, GeneValue>

export function defaultBrush(): Brush {
  return Object.fromEntries(GENES.map((g) => [g.id, g.default]))
}

export const n = (b: Brush, id: string) => b[id] as number
export const on = (b: Brush, id: string) => b[id] as boolean
export const s = (b: Brush, id: string) => b[id] as string

/** Clamp/round a value into its gene's range. */
export function clampGene(g: Gene, v: GeneValue): GeneValue {
  if (g.kind === 'num' || g.kind === 'int' || g.kind === 'seed') {
    let x = Math.min(g.max!, Math.max(g.min!, v as number))
    if (g.kind !== 'num') x = Math.round(x)
    return x
  }
  return v
}

export const MATERIALS: { id: string; name: string; genes: Partial<Brush> }[] = [
  { id: 'ink', name: 'Ink', genes: { tipForm: 'round', tipHardness: 0.9, tipRoughness: 0.1, spacing: 0.06, sizeControl: 'pressure', flow: 1 } },
  {
    id: 'charcoal', name: 'Charcoal',
    genes: {
      tipForm: 'grainy', tipHardness: 0.5, tipRoughness: 0.6, tipPorosity: 0.4, spacing: 0.1, angleJitter: 0.3,
      grainOn: true, grainType: 'paper', grainMode: 'height', grainDepth: 0.7, opacityControl: 'pressure', flow: 0.7,
    },
  },
  {
    id: 'chalk', name: 'Chalk',
    genes: {
      tipForm: 'torn', tipHardness: 0.6, tipRoughness: 0.7, tipPorosity: 0.5, spacing: 0.15, roundness: 0.7,
      grainOn: true, grainType: 'concrete', grainMode: 'subtract', grainDepth: 0.6, angleControl: 'direction',
    },
  },
  {
    id: 'drybrush', name: 'Dry brush',
    genes: {
      tipForm: 'bristly', tipHardness: 0.8, tipRoughness: 0.5, roundness: 0.5, spacing: 0.05, angleControl: 'direction',
      grainOn: true, grainType: 'fibre', grainMode: 'linearHeight', grainDepth: 0.5, opacityControl: 'pressure',
    },
  },
  {
    id: 'gouache', name: 'Gouache',
    genes: {
      tipForm: 'splotch', tipHardness: 0.6, tipRoughness: 0.3, spacing: 0.08, flow: 0.5, wetEdges: true,
      grainOn: true, grainType: 'canvas', grainMode: 'multiply', grainDepth: 0.3, colorOn: true, briJitter: 0.08, opacity: 0.9,
    },
  },
  {
    id: 'spray', name: 'Spray',
    genes: {
      tipForm: 'grainy', tipHardness: 0.2, tipPorosity: 0.8, tipDetail: 6, spacing: 0.25, scatter: 1.2, bothAxes: true, count: 3,
      sizeJitter: 0.5, flow: 0.4, buildUp: true, sizeControl: 'off', flowControl: 'pressure',
    },
  },
  {
    id: 'bark', name: 'Bark rub',
    genes: {
      tipForm: 'torn', tipHardness: 0.7, tipRoughness: 0.5, spacing: 0.08, size: 40,
      grainOn: true, grainType: 'bark', grainMode: 'subtract', grainDepth: 0.85, grainScale: 1.4, opacityControl: 'pressure', flow: 0.8,
    },
  },
  {
    id: 'stone', name: 'Stone',
    genes: {
      tipForm: 'splotch', tipHardness: 0.7, tipRoughness: 0.4, spacing: 0.1, size: 40,
      grainOn: true, grainType: 'stone', grainMode: 'multiply', grainDepth: 0.75, grainScale: 1.2, colorOn: true, briJitter: 0.12,
    },
  },
  {
    id: 'crosshatch', name: 'Crosshatch',
    genes: {
      tipForm: 'round', tipHardness: 0.6, spacing: 0.08, size: 40,
      grainOn: true, grainType: 'crosshatch', grainMode: 'height', grainDepth: 0.9, grainScale: 0.8, opacityControl: 'pressure', flow: 0.85,
    },
  },
  {
    id: 'watercolour', name: 'Watercolour',
    genes: {
      tipForm: 'splotch', tipHardness: 0.25, tipRoughness: 0.4, spacing: 0.06, flow: 0.35, wetEdges: true, size: 40,
      grainOn: true, grainType: 'watercolour', grainMode: 'multiply', grainDepth: 0.5, colorOn: true, fgbgJitter: 0.3, colorPerTip: false,
    },
  },
  {
    id: 'pencil', name: 'Pencil',
    genes: {
      tipForm: 'grainy', tipHardness: 0.85, tipRoughness: 0.15, tipPorosity: 0.15, tipDetail: 7, spacing: 0.08, size: 8,
      grainOn: true, grainType: 'paper', grainMode: 'height', grainDepth: 0.8, opacityControl: 'pressure', flow: 0.8,
    },
  },
]

export function materialBrush(id: string): Brush {
  const m = MATERIALS.find((x) => x.id === id) ?? MATERIALS[0]
  return { ...defaultBrush(), ...m.genes } as Brush
}
