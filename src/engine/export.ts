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

export function abrEntry(name: string, brush: Brush): AbrEntry {
  return {
    name,
    brush,
    tip: bitmap(croppedTip(tipRecipe(brush))),
    dual: on(brush, 'dualOn') ? bitmap(croppedTip(dualRecipe(brush))) : undefined,
    pattern: on(brush, 'grainOn') ? grainPattern(brush) : undefined,
  }
}
