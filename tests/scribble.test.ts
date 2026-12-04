import { describe, expect, it } from 'vitest'
import { point, type Path } from '../src/engine/path'
import { capScribble, lineLength, SCRIBBLE } from '../src/ui/scribble'

const line = (len: number): Path => ({ hasTilt: false, points: [point(0, 0.5), point(len, 0.5)] })

describe('scribble limits', () => {
  it('measures length in card widths', () => {
    expect(lineLength(line(0.8).points, 0.62)).toBeCloseTo(0.8)
    expect(lineLength([point(0, 0), point(0, 1)], 0.62)).toBeCloseTo(0.62)
  })
  it('drops the oldest lines when all lines together get too long', () => {
    const lines = Array.from({ length: 5 }, () => line(2))
    const kept = capScribble(lines, 0.62)
    expect(kept.length).toBe(Math.floor(SCRIBBLE.MAX_TOTAL / 2))
    expect(kept.at(-1)).toBe(lines.at(-1))
  })
  it('keeps at most MAX_LINES short lines', () => {
    expect(capScribble(Array.from({ length: 20 }, () => line(0.1)), 0.62).length).toBe(SCRIBBLE.MAX_LINES)
  })
})
