import { describe, expect, it } from 'vitest'
import { defaultBrush, type Brush } from '../src/engine/brush'
import { type Path, point } from '../src/engine/path'
import { planStroke } from '../src/engine/stroke'

const line = (len: number, p = 1): Path => ({ points: [point(0, 0, p), point(len, 0, p)], hasTilt: false })
const brush = (over: Partial<Brush>): Brush => ({ ...defaultBrush(), smoothing: 0, ...over } as Brush)

describe('planStroke', () => {
  it('places dabs every spacing x diameter along a straight line', () => {
    // 20 px brush, 50% spacing -> a dab every 10 px over 100 px: 0,10,...,100 = 11 dabs
    const dabs = planStroke(brush({ size: 20, spacing: 0.5, sizeControl: 'off' }), line(100), 1)
    expect(dabs).toHaveLength(11)
    expect(dabs[3].x).toBeCloseTo(30)
    expect(dabs.every((d) => d.d === 20)).toBe(true)
  })

  it('pen pressure scales the size between minimum diameter and full size', () => {
    const b = brush({ size: 40, sizeControl: 'pressure', minDiameter: 0.25 })
    expect(planStroke(b, line(10, 1), 1)[0].d).toBeCloseTo(40)
    expect(planStroke(b, line(10, 0), 1)[0].d).toBeCloseTo(10) // 25% of 40
  })

  it('fade shrinks the stroke to the minimum after the fade length', () => {
    const b = brush({ size: 20, spacing: 0.05, sizeControl: 'fade', fadeSteps: 10, minDiameter: 0.5 })
    const dabs = planStroke(b, line(200), 1)
    expect(dabs[0].d).toBeCloseTo(20)
    expect(dabs[dabs.length - 1].d).toBeCloseTo(10)
  })

  it('direction control turns the tip with the path', () => {
    const down: Path = { points: [point(0, 0), point(0, 100)], hasTilt: false }
    const [dab] = planStroke(brush({ angleControl: 'direction', angle: 0 }), down, 1)
    expect(dab.angle).toBeCloseTo(Math.PI / 2)
  })

  it('count makes several dabs per step and scatter moves them off the path', () => {
    const dabs = planStroke(brush({ size: 10, spacing: 1, sizeControl: 'off', count: 3, scatter: 2 }), line(100), 4)
    expect(dabs).toHaveLength(11 * 3)
    expect(dabs.some((d) => Math.abs(d.y) > 1)).toBe(true)
    expect(dabs.every((d) => Math.abs(d.y) <= 2 * 10 + 1e-9)).toBe(true)
  })

  it('is deterministic for a seed and varies across seeds', () => {
    const b = brush({ sizeJitter: 0.8, angleJitter: 0.5, scatter: 1 })
    expect(planStroke(b, line(100), 7)).toEqual(planStroke(b, line(100), 7))
    expect(planStroke(b, line(100), 7)).not.toEqual(planStroke(b, line(100), 8))
  })
})
