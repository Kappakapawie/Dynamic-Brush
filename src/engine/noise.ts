/** murmur3 finaliser (same as random.ts). */
function fmix(h: number): number {
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h
}

/**
 * Hash of an integer lattice point to [0, 1). Same result as
 * `hashSeed(seed, x, y) / 2^32`, unrolled because it runs millions of times per round.
 */
function lattice(seed: number, x: number, y: number): number {
  let h = 0x9e3779b9
  h = fmix(Math.imul(h ^ (Math.floor(seed) | 0), 0x85ebca6b) + 0x27d4eb2f)
  h = fmix(Math.imul(h ^ (Math.floor(x) | 0), 0x85ebca6b) + 0x27d4eb2f)
  h = fmix(Math.imul(h ^ (Math.floor(y) | 0), 0x85ebca6b) + 0x27d4eb2f)
  return (h >>> 0) / 4294967296
}

const wrapP = (v: number, period: number) => (period > 0 ? ((v % period) + period) % period : v)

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
  const xa = wrapP(x0, period), xb = wrapP(x0 + 1, period)
  const ya = wrapP(y0, period), yb = wrapP(y0 + 1, period)
  const a = lattice(seed, xa, ya)
  const b = lattice(seed, xb, ya)
  const c = lattice(seed, xa, yb)
  const d = lattice(seed, xb, yb)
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
  let f1 = 9, f2 = 9
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx, cy = yi + dy
      const wx = wrapP(cx, period), wy = wrapP(cy, period)
      const ex = cx + lattice(seed, wx, wy) - x
      const ey = cy + lattice(seed + 7, wx, wy) - y
      const d = Math.sqrt(ex * ex + ey * ey)
      if (d < f1) { f2 = f1; f1 = d } else if (d < f2) f2 = d
    }
  return { f1, f2 }
}
