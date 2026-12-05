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
/** Textures in groups: realistic cards lean to the real surfaces, fantasy cards to patterns and nature. */
export const GRAIN_GROUPS = {
  paper: ['paper', 'watercolour', 'coldpress', 'laid', 'wrinkled', 'handmade', 'cardboard', 'tooth', 'coldtooth', 'laidtooth', 'roughtooth'],
  fabric: ['canvas', 'burlap', 'fibre', 'linen', 'denim', 'felt', 'knit', 'mesh', 'rope'],
  natural: ['bark', 'wood', 'sand', 'cracked', 'sponge', 'leaf', 'grass', 'fur', 'cork', 'coral', 'leaves', 'treerings'],
  mineral: ['stone', 'concrete', 'marble', 'granite', 'rust', 'terrazzo', 'plaster', 'gravel'],
  pattern: ['crosshatch', 'hatching', 'stipple', 'halftone', 'woodcut', 'ripples', 'scales', 'honeycomb'],
  built: ['brick', 'tiles', 'planks', 'diamondplate', 'chainlink', 'asphalt', 'tyre', 'peeling'],
  liquid: ['drips', 'bubbles', 'splatter', 'oilslick', 'raindrops', 'caustics'],
  wash: ['wash', 'wetinwet', 'backrun', 'tideline', 'pigment', 'salt'],
  organic: ['skin', 'feathers', 'snakeskin', 'cells', 'lichen', 'fingerprint', 'hair', 'fishscales'],
  cosmic: ['stars', 'nebula', 'crystals', 'glitch', 'circuit', 'runes'],
  dream: ['aurora', 'wormhole', 'fractal', 'plasma', 'galaxy', 'lightning', 'iridescent', 'soundwaves', 'topo', 'moire', 'kaleidoscope', 'chrome'],
} as const
export const GRAIN_TYPES = Object.values(GRAIN_GROUPS).flat() as readonly string[]
/** Real: everything you find in the world (spec 008). Unreal: things not found in nature (graphic patterns, cosmic, dream). */
export const REAL_GRAINS: readonly string[] = [...GRAIN_GROUPS.paper, ...GRAIN_GROUPS.fabric, ...GRAIN_GROUPS.natural, ...GRAIN_GROUPS.mineral, ...GRAIN_GROUPS.built, ...GRAIN_GROUPS.liquid, ...GRAIN_GROUPS.wash, ...GRAIN_GROUPS.organic]
export const FANCY_GRAINS: readonly string[] = [...GRAIN_GROUPS.pattern, ...GRAIN_GROUPS.cosmic, ...GRAIN_GROUPS.dream]

/** Plain names for the card labels. */
export const GRAIN_NAMES: Record<string, string> = {
  paper: 'paper', watercolour: 'watercolour paper', canvas: 'canvas', burlap: 'burlap', cardboard: 'cardboard',
  bark: 'tree bark', wood: 'wood grain', stone: 'stone', concrete: 'concrete', sand: 'sand', cracked: 'cracked earth',
  crosshatch: 'crosshatch', hatching: 'hatching', stipple: 'stipple', sponge: 'sponge', fibre: 'fibre',
  coldpress: 'cold-press paper', laid: 'laid paper', wrinkled: 'wrinkled paper', handmade: 'handmade paper',
  tooth: 'fine paper tooth', coldtooth: 'cold-press tooth', laidtooth: 'laid tooth', roughtooth: 'rough tooth',
  linen: 'linen', denim: 'denim', felt: 'felt', knit: 'knit', mesh: 'mesh',
  leaf: 'leaf veins', grass: 'grass', fur: 'fur', cork: 'cork', coral: 'coral',
  marble: 'marble', granite: 'granite', rust: 'rust', terrazzo: 'terrazzo', plaster: 'plaster',
  halftone: 'halftone', woodcut: 'woodcut', ripples: 'ripples', scales: 'scales', honeycomb: 'honeycomb',
  brick: 'brick', tiles: 'tiles', planks: 'wood planks', diamondplate: 'tread plate', chainlink: 'chain-link', asphalt: 'asphalt',
  drips: 'drips', bubbles: 'bubbles', splatter: 'splatter', oilslick: 'oil slick', raindrops: 'raindrops', caustics: 'caustics',
  wash: 'flat wash', wetinwet: 'wet-in-wet', backrun: 'backrun', tideline: 'tide line', pigment: 'pigment clumps', salt: 'salt burst',
  skin: 'skin', feathers: 'feathers', snakeskin: 'snakeskin', cells: 'cells', lichen: 'lichen', fingerprint: 'fingerprint',
  stars: 'stars', nebula: 'nebula', crystals: 'crystals', glitch: 'glitch', circuit: 'circuit board', runes: 'runes',
  tyre: 'tyre tracks', hair: 'hair', leaves: 'fallen leaves', gravel: 'gravel', rope: 'rope', fishscales: 'fish scales', treerings: 'tree rings', peeling: 'peeling paint',
  aurora: 'aurora', wormhole: 'wormhole', fractal: 'fractal', plasma: 'plasma', galaxy: 'spiral galaxy', lightning: 'lightning', iridescent: 'iridescent film',
  soundwaves: 'sound waves', topo: 'topographic', moire: 'moiré', kaleidoscope: 'kaleidoscope', chrome: 'liquid chrome',
}
const TIP_NAMES: Record<string, string> = { round: 'Round', ellipse: 'Oval', torn: 'Torn', bristly: 'Bristle', grainy: 'Grainy', splotch: 'Blotchy' }

/** The texture's name; a mix names both ("paper × laid", "lichen in bark", "bark collage with stars"). */
export function textureName(b: Brush): string {
  const a = GRAIN_NAMES[b.grainType as string] ?? 'textured'
  if (!b.mixOn || ((b.mixAmount as number) ?? 0.5) <= 0 || b.mixType === b.grainType) return a
  const m = GRAIN_NAMES[b.mixType as string] ?? 'texture', w = MIX_WORDS[b.mixMode as string] ?? '×'
  return w === 'in' ? `${m} in ${a}` : `${a} ${w} ${m}`
}

/** A short plain-language description of a brush, for the card label. */
export function describe(b: Brush): string {
  const parts = [`${TIP_NAMES[b.tipForm as string] ?? 'Custom'} tip`]
  if (b.grainOn) parts.push(`${textureName(b)} texture`)
  const traits: string[] = []
  const wet = (b.wetness as number) || 0
  if (b.material === 'marker') traits.push('marker')
  if (wet >= 0.15) traits.push(wet >= 0.85 ? 'very wet' : wet >= 0.5 ? 'wet paint' : 'firm paint')
  if (((b.granulation as number) || 0) >= 0.25) traits.push('granulating')
  if (((b.blooms as number) || 0) >= 0.2) traits.push('blooms')
  if (((b.bleed as number) || 0) >= 0.3) traits.push('bleeding edges')
  if (((b.pooling as number) || 0) >= 0.3) traits.push('ink pools at the ends')
  if (b.dualOn) traits.push('broken edges')
  if ((b.scatter as number) > 0.5 || (b.count as number) > 2) traits.push('scattered')
  if ((b.spacing as number) > 0.6) traits.push('dotted')
  if (b.wetEdges) traits.push('wet edges')
  if (b.colorOn && ((b.hueJitter as number) > 0.02 || (b.fgbgJitter as number) > 0.2 || (b.briJitter as number) > 0.1)) traits.push('colour shifts')
  if ([b.sizeControl, b.opacityControl, b.flowControl].includes('fade')) traits.push('fades out')
  if (b.angleControl === 'direction' && (b.roundness as number) < 0.7) traits.push('calligraphic')
  return [...parts, ...traits.slice(0, 2)].join(' · ')
}
/** How two textures merge (spec 008): both at once, contrast, big + small, one inside the other, an in-between, a cut-paper collage. */
export const MIX_MODES = ['multiply', 'overlay', 'bigsmall', 'inside', 'morph', 'collage'] as const
const MIX_WORDS: Record<string, string> = { multiply: '×', overlay: '×', bigsmall: '+', inside: 'in', morph: '↔', collage: 'collage with' }

export const TEXTURE_MODES = [
  'multiply', 'subtract', 'darken', 'overlay', 'colorDodge',
  'colorBurn', 'linearBurn', 'hardMix', 'height', 'linearHeight',
] as const
export const DUAL_MODES = [
  'multiply', 'darken', 'overlay', 'colorDodge', 'colorBurn', 'linearBurn', 'hardMix', 'linearHeight',
] as const
export const CONTROLS = ['off', 'fade', 'pressure', 'tilt'] as const
export const ANGLE_CONTROLS = ['off', 'fade', 'pressure', 'tilt', 'initialDirection', 'direction'] as const
export const BLEND_MODES = ['normal', 'multiply', 'darken', 'colorBurn', 'linearBurn', 'screen', 'lighten', 'colorDodge', 'linearDodge'] as const
/** Each darkening blend mode and its lightening twin (Photoshop's own pairs). */
const DARK_TO_LIGHT: Record<string, string> = { multiply: 'screen', darken: 'lighten', colorBurn: 'colorDodge', linearBurn: 'linearDodge' }
const LIGHT_TO_DARK: Record<string, string> = Object.fromEntries(Object.entries(DARK_TO_LIGHT).map(([d, l]) => [l, d]))

/** Is this paper dark (perceived lightness under 0.4)? Colours are 0..1 RGB. */
export const isDarkPaper = (rgb: readonly number[]): boolean => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] < 0.4

/**
 * Fit the brush's blend mode to the paper: on dark paper a darkening mode (multiply, darken,
 * burn) would turn a light brush colour dark and vanish, so it becomes its lightening twin
 * (screen, lighten, dodge); on light paper the other way round. Everything else is kept.
 */
export function fitPaper(b: Brush, dark: boolean): Brush {
  const m = b.blendMode as string
  const to = dark ? DARK_TO_LIGHT[m] : LIGHT_TO_DARK[m]
  return to ? { ...b, blendMode: to } : b
}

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
  num('grainScale', 'grain', 'Grain scale', 0.15, 3, 1), // ps: textureScale (spec 009: down to 0.15 for a fine paper tooth)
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
  num('wetness', 'flow', 'Wetness', 0, 1, 0), // spec 005: 0 dry (paints over) .. 1 very wet (blends into the paint under it); ps: Mixer Brush
  // spec 006: real-media effects (preview only in Photoshop, except the closest settings on export)
  num('granulation', 'grain', 'Granulation', 0, 1, 0), // pigment settles into the dips of the paper
  num('blooms', 'flow', 'Blooms', 0, 1, 0), // cauliflower blooms: pale spots with dark rims inside the wash
  num('bleed', 'flow', 'Bleed', 0, 1, 0), // edges feather out unevenly into the paper, darker at the rim
  num('pooling', 'flow', 'Ink pooling', 0, 1, 0), // ink pools darker where the nib starts and stops
  // spec 008: a second texture merged into the first (baked into one pattern on export)
  bool('mixOn', 'grain', 'Mix textures', false),
  choice('mixType', 'grain', 'Second texture', GRAIN_TYPES, 'canvas'),
  seed('mixSeed', 'grain', 'Second texture variation'),
  choice('mixMode', 'grain', 'Mix mode', MIX_MODES, 'multiply'),
  bool('mixInvert', 'grain', 'Mix into the dips', false),
  num('mixAmount', 'grain', 'Mix amount', 0, 1, 0.5),
  num('mixScale', 'grain', 'Second texture size', 0.5, 4, 1), // snapped to ½, 1, 2, 3, 4 so the mix tiles
  // spec 009: the least flow a light touch still gives (ps: Transfer > Flow > Minimum), so a light
  // pencil stroke still catches the tops of the paper tooth in Height mode
  num('minFlow', 'flow', 'Minimum flow', 0, 1, 0),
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

