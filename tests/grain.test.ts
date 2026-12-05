import { describe, expect, it } from 'vitest'
import { GRAIN_TYPES } from '../src/engine/brush'
import { makeGrain } from '../src/engine/grain'

const N = 128
describe('textures (spec 004: 90 of them in 11 groups)', () => {
  const tiles = GRAIN_TYPES.map((type) => ({ type, m: makeGrain({ type, seed: 7 }) }))

  it('every texture tiles seamlessly (the wrap seam is no bigger jump than one inside the tile)', () => {
    for (const { type, m } of tiles) {
      const at = (x: number, y: number) => m.data[((y + N) % N) * N + ((x + N) % N)]
      const col = (x: number) => { let d = 0; for (let y = 0; y < N; y++) d += Math.abs(at(x, y) - at(x + 1, y)); return d }
      const row = (y: number) => { let d = 0; for (let x = 0; x < N; x++) d += Math.abs(at(x, y) - at(x, y + 1)); return d }
      let maxH = 0, maxV = 0
      for (let k = 0; k < N - 1; k++) { maxH = Math.max(maxH, col(k)); maxV = Math.max(maxV, row(k)) }
      expect(col(N - 1), `${type} left/right`).toBeLessThanOrEqual(maxH * 1.1 + 1)
      expect(row(N - 1), `${type} top/bottom`).toBeLessThanOrEqual(maxV * 1.1 + 1)
    }
  })

  it('all textures look different from each other', () => {
    for (let a = 0; a < tiles.length; a++) for (let b = a + 1; b < tiles.length; b++) {
      let d = 0
      for (let i = 0; i < N * N; i++) d += Math.abs(tiles[a].m.data[i] - tiles[b].m.data[i])
      expect(d / (N * N), `${tiles[a].type} vs ${tiles[b].type}`).toBeGreaterThan(0.08)
    }
  })

  it('every texture has contrast (not flat)', () => {
    for (const { type, m } of tiles) {
      const mean = m.data.reduce((a, x) => a + x, 0) / m.data.length
      const sd = Math.sqrt(m.data.reduce((a, x) => a + (x - mean) ** 2, 0) / m.data.length)
      expect(sd, type).toBeGreaterThan(0.08)
    }
  })

  it('building tiles stays fast (average under 15 ms, none over 40 ms; fastest of 5, other test files share the CPU)', () => {
    for (const type of GRAIN_TYPES) makeGrain({ type, seed: 1 })
    let total = 0
    for (const type of GRAIN_TYPES) {
      let best = Infinity
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now()
        makeGrain({ type, seed: 5000 + i * 7919 })
        best = Math.min(best, performance.now() - t0)
      }
      expect(best, type).toBeLessThan(40) // ~5-18 ms alone; tiles are cached once built
      total += best
    }
    expect(total / GRAIN_TYPES.length).toBeLessThan(15)
  }, 20000) // 70 textures x 6 builds: over vitest's default 5 s when other files share the CPU
})
