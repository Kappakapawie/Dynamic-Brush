/** Builds everything a brush needs in an .abr: main tip, break-up tip and grain pattern. */
import type { AbrEntry, Bitmap } from './abr'
import { type Brush, on } from './brush'
import { grainRecipe, makeGrain } from './grain'
import { type Mask, toBytes } from './mask'
import { croppedTip, dualRecipe, tipRecipe } from './tip'

const bitmap = (m: Mask): Bitmap => ({ w: m.w, h: m.h, bytes: toBytes(m) })

/** The raw grain as a pattern (white = high, takes paint); invert, brightness and contrast are written as Photoshop settings. */
export function grainPattern(b: Brush): Bitmap {
  return bitmap(makeGrain(grainRecipe(b)))
}

/**
 * The closest Photoshop brush (spec 006): Photoshop can't store granulation, blooms, bleed or
 * ink pooling. Granulation becomes the watercolour paper texture, strong bleeding turns on wet
 * edges; blooms and pooling are dropped (see `previewOnly`).
 */
export function forPhotoshop(b: Brush): Brush {
  const out = { ...b }
  const gran = (b.granulation as number) || 0
  if (gran > 0) {
    if (!b.grainOn) Object.assign(out, { grainOn: true, grainType: 'watercolour', grainMode: 'multiply', grainDepth: 0 })
    out.grainDepth = Math.max(out.grainDepth as number, 0.3 + 0.6 * gran)
  }
  if (((b.bleed as number) || 0) > 0.3) out.wetEdges = true
  return out
}

/** The effects the card shows that the exported Photoshop brush can only approximate or can't do. */
export function previewOnly(b: Brush): string[] {
  const out: string[] = []
  if (((b.granulation as number) || 0) > 0) out.push('granulation (exported as paper texture)')
  if (((b.blooms as number) || 0) > 0) out.push('blooms')
  if (((b.bleed as number) || 0) > 0) out.push(((b.bleed as number) > 0.3 ? 'bleeding edges (exported as wet edges)' : 'bleeding edges'))
  if (((b.pooling as number) || 0) > 0) out.push('ink pooling at the ends')
  return out
}

export function abrEntry(name: string, b: Brush): AbrEntry {
  const brush = forPhotoshop(b)
  return {
    name,
    brush,
    tip: bitmap(croppedTip(tipRecipe(brush))),
    dual: on(brush, 'dualOn') ? bitmap(croppedTip(dualRecipe(brush))) : undefined,
    pattern: on(brush, 'grainOn') ? grainPattern(brush) : undefined,
  }
}
