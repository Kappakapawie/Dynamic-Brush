import { hashSeed } from './random'

/** Hash of an integer lattice point to [0, 1). */
function lattice(seed: number, x: number, y: number): number {
  return hashSeed(seed, x, y) / 4294967296
}

const smooth = (t: number) => t * t * (3 - 2 * t)

/**
 * Value noise in [0, 1]. With `period` the noise tiles every `period` lattice units,
 * which makes seamless grain textures.
 */
export function valueNoise(seed: number, x: number, y: number, period = 0): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = smooth(x - x0)
  const fy = smooth(y - y0)
  const wrap = (v: number) => (period > 0 ? ((v % period) + period) % period : v)
  const a = lattice(seed, wrap(x0), wrap(y0))
  const b = lattice(seed, wrap(x0 + 1), wrap(y0))
  const c = lattice(seed, wrap(x0), wrap(y0 + 1))
  const d = lattice(seed, wrap(x0 + 1), wrap(y0 + 1))
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
}

/** Fractal (fBm) value noise in [0, 1]. */
export function fbm(seed: number, x: number, y: number, octaves = 4, period = 0): number {
  let sum = 0
  let amp = 0.5
  let norm = 0
  let f = 1
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(seed + o * 1013, x * f, y * f, period > 0 ? period * f : 0)
    norm += amp
    amp *= 0.5
    f *= 2
  }
  return sum / norm
}

/**
 * Cellular (Worley) noise: one jittered point per lattice cell. Returns the distances to
 * the nearest (f1) and second-nearest (f2) points, in cell units. Tiles every `period` cells.
 */
export function worley(seed: number, x: number, y: number, period = 0): { f1: number; f2: number } {
  const xi = Math.floor(x), yi = Math.floor(y)
  const wrap = (v: number) => (period > 0 ? ((v % period) + period) % period : v)
  let f1 = 9, f2 = 9
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx, cy = yi + dy
      const px = cx + lattice(seed, wrap(cx), wrap(cy))
      const py = cy + lattice(seed + 7, wrap(cx), wrap(cy))
      const d = Math.hypot(px - x, py - y)
      if (d < f1) { f2 = f1; f1 = d } else if (d < f2) f2 = d
    }
  return { f1, f2 }
}
