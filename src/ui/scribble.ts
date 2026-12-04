import type { Path, PathPoint } from '../engine/path'

/**
 * Limits for drawing on a card, so a long drag can't freeze the page: one line is at most
 * `MAX_LINE` card-widths long and `MAX_POINTS` points; all lines together at most `MAX_TOTAL`
 * card-widths (the oldest lines drop out first). On the big canvas one stroke is at most
 * `BIG_STROKE` canvas widths and `BIG_POINTS` points; then it ends and you paint on. Lengths are in card widths (the card is 1 wide).
 */
export const SCRIBBLE = { MAX_LINE: 2.5, MAX_POINTS: 500, MAX_TOTAL: 6, MAX_LINES: 8, MIN_STEP: 0.004, BIG_STROKE: 4, BIG_POINTS: 1500 }

/** Length of a path in card widths; `aspect` = height / width of the card. */
export function lineLength(points: readonly PathPoint[], aspect: number): number {
  let d = 0
  for (let i = 1; i < points.length; i++) d += Math.hypot(points[i].x - points[i - 1].x, (points[i].y - points[i - 1].y) * aspect)
  return d
}

/** Keep the newest lines that fit the total budget (always the newest one). */
export function capScribble(lines: Path[], aspect: number): Path[] {
  const out: Path[] = []
  let total = 0
  for (let i = lines.length - 1; i >= 0 && out.length < SCRIBBLE.MAX_LINES; i--) {
    total += lineLength(lines[i].points, aspect)
    if (out.length && total > SCRIBBLE.MAX_TOTAL) break
    out.unshift(lines[i])
  }
  return out
}
