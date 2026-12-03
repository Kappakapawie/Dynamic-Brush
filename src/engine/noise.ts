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
