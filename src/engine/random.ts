/** Seeded random numbers. Every random choice in the engine flows from a seed. */

export type Rng = {
  /** Uniform in [0, 1). */
  next(): number
  /** Uniform in [a, b). */
  range(a: number, b: number): number
  /** Uniform in [-1, 1). */
  signed(): number
  /** Standard normal (mean 0, sd 1). */
  gauss(): number
  /** Integer in [0, n). */
  int(n: number): number
  pick<T>(items: readonly T[]): T
}

/** mulberry32: small, fast, good enough for visuals. */
export function rng(seed: number): Rng {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    signed: () => next() * 2 - 1,
    gauss: () => {
      const u = Math.max(next(), 1e-12)
      const v = next()
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
    },
    int: (n) => Math.floor(next() * n),
    pick: (items) => items[Math.floor(next() * items.length)],
  }
}

/** Combine numbers into one 32-bit seed. */
export function hashSeed(...parts: number[]): number {
  let h = 0x9e3779b9
  for (const p of parts) {
    h = Math.imul(h ^ (Math.floor(p) | 0), 0x85ebca6b)
    h = fmix(h + 0x27d4eb2f)
  }
  return h >>> 0
}

/** murmur3 finaliser: every input bit affects every output bit. */
function fmix(h: number): number {
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h
}
