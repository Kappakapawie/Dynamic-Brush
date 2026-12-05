/** Mouse-over explanations for everything on screen, in plain words (one place to edit them). */

/** Nudge chips: what each push changes. */
export const NUDGE_HINTS: Record<string, string> = {
  rougher: 'Rougher edges: ragged tip edge, more holes, deeper texture, more jitter',
  smoother: 'Smoother edges: cleaner tip edge, fewer holes, softer texture, less jitter',
  softer: 'Softer: soft tip edge, lighter texture, less flow and opacity',
  harder: 'Crisper: hard tip edge, darker texture, more flow and opacity',
  wetter: 'Wetter: wetter paint that blends more with the colours under it (where the tool allows), wet edges on, less flow, softer tip',
  drier: 'Drier: paint that blends less and covers more, wet edges off, more holes in the tip, deeper texture',
  broken: 'More broken: holes, a scattered second tip and gaps between dabs',
  whole: 'Less broken: one solid stroke: the second tip off, fewer holes, smaller gaps between dabs, less size jitter',
  finer: 'Finer grain: smaller texture and finer edge detail',
  coarser: 'Coarser grain: bigger texture and coarser edge detail',
  scattered: 'More scattered: dabs spread away from the line, more of them, more size jitter',
  tighter: 'Less scattered: dabs stay on the line, fewer of them, less jitter',
  taper: 'Tighter taper: the line gets thin at a light touch and swells when you press (size follows pressure, a low minimum size)',
  wide: 'Wider taper: the line stays nearly full width at a light touch (a high minimum size)',
  livelier: 'More colour life: small hue, saturation and brightness shifts along the stroke',
  calmer: 'Calmer colour: fewer colour shifts along the stroke',
}
export const NUDGE_FOOT = 'Click for nine new versions of your brush pushed this way (only parts that may change)'

/** Explore aspects (Keep, Work on, ♥ chips). */
export const ASPECT_HINTS: Record<string, string> = {
  shape: 'Shape: the tip itself, its form, edge, softness and angle',
  texture: 'Texture: the grain inside the stroke and the second tip that breaks it up',
  motion: 'Motion: spacing, scatter and jitter, and what pressure, tilt and direction do',
  colour: 'Colour: how the colour shifts along the stroke',
  flow: 'Flow: opacity, flow, wet edges and how the stroke blends with paint below',
  spread: 'Spread: how far the dabs fly off the line you draw, and how many there are; tight on the left, wide on the right',
  jitter: 'Jitter: how much each dab\'s size, angle and roundness wander; tidy on the left, wild on the right',
}

/** What a card's tag means. */
export function tagHint(tag: string | undefined, current: boolean): string {
  if (current) return 'Your brush: the one you picked. The other eight grew from it'
  if (!tag) return ''
  if (tag === 'All new') return 'All new: a whole new brush grown from yours; every part you don\'t keep can change'
  if (tag === 'A little different') return 'A little different: your brush with a few small changes'
  if (tag === 'Closer to ♥') return 'Closer to ♥: stays near the card you hearted, small changes only'
  if (tag === 'New around ♥') return 'New around ♥: keeps what seemed special in your ♥ card, the rest is new'
  if (tag.startsWith('Slightly new')) return `${tag}: a small change to the part you are working on`
  if (tag.startsWith('New ')) return `${tag}: you are working on this, so only it changed`
  const m = tag.match(/^Your (.+) · new (.+)$/)
  if (m) return `Keeps your ${m[1]} exactly and tries a new ${m[2]}, to see what it brings out`
  return tag
}

export const LABEL_HINT = 'What this brush is made of: tip, texture and its main traits'

export const COLUMN_HINTS = [
  'Realistic: brushes that behave like real art tools',
  'In between: a little past what real tools do',
  'Fantasy: what no real tool can do (rainbow colour, wild scatter, strange modes); grows wilder over the rounds',
]
