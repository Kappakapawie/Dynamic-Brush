import { type Brush, n, on, s } from './brush'
import { type Path, smoothPath, walker } from './path'
import { rng } from './random'

/** One stamp of the tip. */
export type Dab = {
  x: number
  y: number
  /** Diameter in px. */
  d: number
  /** Radians. */
  angle: number
  round: number
  flipX: boolean
  flipY: boolean
  /** Paint per stamp, 0..1 (flow x controls x jitter). */
  flow: number
  /** Opacity factor, 0..1. */
  opacity: number
  /** Colour: 0 = foreground, 1 = background, plus HSB offsets. */
  mix: number
  dh: number
  ds: number
  db: number
  /** Texture depth for Texture Each Tip. */
  depth: number
  /** Dab index along the stroke (before scatter copies). */
  i: number
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)

/** Value of a control (Off/Fade/Pen Pressure/Pen Tilt) at a dab; 1 = full effect of the base value. */
export function controlValue(kind: string, i: number, p: number, tilt: number, fadeSteps: number, hasTilt: boolean): number {
  switch (kind) {
    case 'fade':
      return clamp01(1 - i / fadeSteps)
    case 'pressure':
      return p
    case 'tilt':
      return hasTilt ? tilt : 1
    default:
      return 1
  }
}

/**
 * Path + brush + seed -> dabs. `scale` multiplies the brush size (previews draw the
 * brush smaller than its export size).
 */
export function planStroke(b: Brush, path: Path, seed: number, scale = 1): Dab[] {
  const r = rng(seed)
  const pth = smoothPath(path, n(b, 'smoothing'))
  const w = walker(pth)
  const dabs: Dab[] = []
  const base = n(b, 'size') * scale
  const spacing = n(b, 'spacing')
  const fadeSteps = n(b, 'fadeSteps')
  const minD = n(b, 'minDiameter')
  const minR = n(b, 'minRoundness')
  const baseAngle = (n(b, 'angle') * Math.PI) / 180
  const colorOn = on(b, 'colorOn')
  const perTip = on(b, 'colorPerTip')
  const strokeColour = { mix: r.next() * n(b, 'fgbgJitter'), dh: r.signed() * n(b, 'hueJitter'), ds: r.signed() * n(b, 'satJitter'), db: r.signed() * n(b, 'briJitter') }
  const start = w.at(0)
  const initialDir = start.dir
  let sArc = 0
  let i = 0
  const maxDabs = 30000 // safety only: fine spacing with a small minimum size needs many dabs
  while (sArc <= w.total + 1e-6 && dabs.length < maxDabs) {
    const pt = w.at(sArc)
    const tilt = Math.min(1, Math.hypot(pt.tx, pt.ty))
    const ctl = (k: string) => controlValue(s(b, k), i, pt.p, tilt, fadeSteps, pth.hasTilt)

    let d = base * lerp(minD, 1, ctl('sizeControl'))
    d *= Math.max(minD, 1 - n(b, 'sizeJitter') * r.next())
    d = Math.max(0.5, d)

    let angle = baseAngle + r.signed() * n(b, 'angleJitter') * Math.PI
    const ac = s(b, 'angleControl')
    if (ac === 'direction') angle += pt.dir
    else if (ac === 'initialDirection') angle += initialDir
    else if (ac !== 'off') angle += (1 - controlValue(ac, i, pt.p, tilt, fadeSteps, pth.hasTilt)) * Math.PI

    const roundness = Math.max(
      minR * n(b, 'roundness'),
      n(b, 'roundness') * lerp(minR, 1, ctl('roundControl')) * (1 - n(b, 'roundJitter') * r.next()),
    )
    const flipX = on(b, 'flipX') !== (on(b, 'flipXJitter') && r.next() < 0.5)
    const flipY = on(b, 'flipY') !== (on(b, 'flipYJitter') && r.next() < 0.5)
    const flow = n(b, 'flow') * lerp(n(b, 'minFlow') || 0, 1, ctl('flowControl')) * (1 - n(b, 'flowJitter') * r.next())
    const opacity = ctl('opacityControl') * (1 - n(b, 'opacityJitter') * r.next())

    let depth = n(b, 'grainDepth')
    if (n(b, 'grainDepthJitter') > 0) depth = Math.max(n(b, 'grainMinDepth'), depth * (1 - n(b, 'grainDepthJitter') * r.next()))

    const col = colorOn
      ? perTip
        ? { mix: clamp01(1 - ctl('fgbgControl') + r.next() * n(b, 'fgbgJitter')), dh: r.signed() * n(b, 'hueJitter'), ds: r.signed() * n(b, 'satJitter'), db: r.signed() * n(b, 'briJitter') }
        : { ...strokeColour, mix: clamp01(1 - ctl('fgbgControl') + strokeColour.mix) }
      : { mix: 0, dh: 0, ds: 0, db: 0 }

    const sc = n(b, 'scatter') * ctl('scatterControl')
    const count = Math.max(1, Math.round(n(b, 'count') * (1 - n(b, 'countJitter') * r.next())))
    const nx = -Math.sin(pt.dir)
    const ny = Math.cos(pt.dir)
    for (let c = 0; c < count; c++) {
      let x = pt.x
      let y = pt.y
      if (sc > 0) {
        const off = r.signed() * sc * d
        x += nx * off
        y += ny * off
        if (on(b, 'bothAxes')) {
          const along = r.signed() * sc * d
          x += Math.cos(pt.dir) * along
          y += Math.sin(pt.dir) * along
        }
      }
      dabs.push({ x, y, d, angle, round: roundness, flipX, flipY, flow, opacity, ...col, depth, i })
    }
    sArc += Math.max(0.5, spacing * d)
    i++
  }
  return dabs
}

/** Dabs of the second tip (Dual Brush): own spacing, scatter and count, few dynamics. */
export function planDual(b: Brush, path: Path, seed: number, scale = 1): Dab[] {
  const r = rng(seed ^ 0x5bd1e995)
  const w = walker(smoothPath(path, n(b, 'smoothing')))
  const d = Math.max(0.5, n(b, 'size') * scale * n(b, 'dualSize'))
  const dabs: Dab[] = []
  const sc = n(b, 'dualScatter')
  const both = on(b, 'dualBothAxes')
  let sArc = 0
  let i = 0
  while (sArc <= w.total + 1e-6 && dabs.length < 6000) {
    const pt = w.at(sArc)
    for (let c = 0; c < n(b, 'dualCount'); c++) {
      const off = r.signed() * sc * d
      const along = both ? r.signed() * sc * d : 0
      dabs.push({
        x: pt.x - Math.sin(pt.dir) * off + Math.cos(pt.dir) * along,
        y: pt.y + Math.cos(pt.dir) * off + Math.sin(pt.dir) * along,
        d, angle: r.next() * Math.PI * 2, round: 1, flipX: false, flipY: false,
        flow: 1, opacity: 1, mix: 0, dh: 0, ds: 0, db: 0, depth: 0, i,
      })
    }
    sArc += Math.max(0.5, n(b, 'dualSpacing') * d)
    i++
  }
  return dabs
}
