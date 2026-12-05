import { describe, expect, it } from 'vitest'
import { exploreRound } from '../src/engine/evolve'
import { isTrue, MATERIALS, materialBrush, ownTextures, trueToTool } from '../src/engine/material'
import type { Brush } from '../src/engine/brush'

const graded = MATERIALS.filter((m) => m.grades)
/** Left column positions in the 3×3 grid (spec 007: always true to the tool). */
const LEFT = [3, 6]
const RIGHT = [2, 5, 8]

/** Start from a material and pick a right-hand (fantasy) card `rounds` times. */
function driftRight(id: string, rounds: number, seed = 1): { brushes: Brush[]; tags: (string | null)[] } {
  let cur = materialBrush(id)
  let res = exploreRound([cur], [], seed, { depth: 0 })
  for (let k = 1; k <= rounds; k++) {
    cur = res.brushes[RIGHT[k % RIGHT.length]]
    res = exploreRound([cur], [], seed + k, { depth: k })
  }
  return res
}

describe('true to the tool (spec 007)', () => {
  it('every material but Texture has a grade axis', () => {
    expect(graded.map((m) => m.id).sort()).toEqual(MATERIALS.map((m) => m.id).filter((id) => id !== 'texture').sort())
  })

  it('after 4 right-hand picks, both left cards are still true to the tool, with its own texture', () => {
    for (const m of graded) {
      const { brushes } = driftRight(m.id, 4)
      for (const i of LEFT) {
        const b = brushes[i]
        expect(isTrue(b), `${m.id} #${i}`).toBe(true)
        const own = ownTextures(b)
        if (b.grainOn && own) expect(own, `${m.id} #${i} ${b.grainType}`).toContain(b.grainType)
      }
    }
  })

  it('the two left cards differ in grade, and picking one keeps a true card on the left', () => {
    for (const m of graded) {
      const { brushes } = driftRight(m.id, 2)
      const [a, b] = LEFT.map((i) => brushes[i].grade as number)
      expect(Math.abs(a - b), m.id).toBeGreaterThan(0.1)
      const next = exploreRound([brushes[LEFT[0]]], [], 42, { depth: 3 })
      for (const i of LEFT) expect(isTrue(next.brushes[i]), m.id).toBe(true)
    }
  })

  it('Pencil: grade 0 (hard) is thinner and lighter than grade 1 (soft), both show the paper tooth', () => {
    const hard = trueToTool('pencil', 0), soft = trueToTool('pencil', 1)
    expect(hard.size as number).toBeLessThan(soft.size as number)
    expect((hard.opacity as number) * (hard.flow as number)).toBeLessThan((soft.opacity as number) * (soft.flow as number))
    expect([hard.grainOn, soft.grainOn]).toEqual([true, true])
    expect(hard.gradeName).toBe('Pencil 4H')
    expect(soft.gradeName).toBe('Pencil 8B')
  })
})
