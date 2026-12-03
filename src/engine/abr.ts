/**
 * Photoshop brush files (.abr, version 6.2). There is no public spec; the layout mirrors a
 * real Photoshop file (Krita's test data) byte for byte where we could inspect it:
 * header, `8BIMsamp` (tip bitmaps), empty `8BIMpatt`, `8BIMdesc` (brush preset
 * descriptors that reference the bitmaps by UUID).
 *
 * Known in M1: tip, size, angle, roundness, spacing, flips, shape dynamics, scattering,
 * transfer controls, wet edges, noise, build-up. Texture, colour dynamics and dual brush
 * are written as "off" until their keys are confirmed from a Photoshop export (M2).
 */
import { type Brush, n, on, s } from './brush'
import { hashSeed } from './random'

export type AbrEntry = { name: string; brush: Brush; tip: { w: number; h: number; bytes: Uint8Array } }

class Writer {
  private buf = new Uint8Array(1 << 16)
  len = 0
  private ensure(k: number) {
    if (this.len + k <= this.buf.length) return
    let size = this.buf.length * 2
    while (size < this.len + k) size *= 2
    const nb = new Uint8Array(size)
    nb.set(this.buf.subarray(0, this.len))
    this.buf = nb
  }
  u8(v: number) { this.ensure(1); this.buf[this.len++] = v & 255 }
  u16(v: number) { this.u8(v >>> 8); this.u8(v) }
  u32(v: number) { this.u16(v >>> 16); this.u16(v & 0xffff) }
  f64(v: number) {
    const b = new Uint8Array(8)
    new DataView(b.buffer).setFloat64(0, v)
    this.bytes(b)
  }
  bytes(b: Uint8Array) { this.ensure(b.length); this.buf.set(b, this.len); this.len += b.length }
  ascii(t: string) { for (let i = 0; i < t.length; i++) this.u8(t.charCodeAt(i)) }
  pad4() { while (this.len % 4) this.u8(0) }
  /** Reserve a u32 and return a function that fills it with the byte count written since. */
  lengthSlot(): () => void {
    const at = this.len
    this.u32(0)
    return () => {
      const v = this.len - at - 4
      this.buf[at] = v >>> 24; this.buf[at + 1] = v >>> 16; this.buf[at + 2] = v >>> 8; this.buf[at + 3] = v
    }
  }
  done() { return this.buf.slice(0, this.len) }
}

/** PackBits per row; returns row byte counts and the packed data. */
export function packBits(row: Uint8Array): Uint8Array {
  const out: number[] = []
  let i = 0
  while (i < row.length) {
    let run = 1
    while (i + run < row.length && run < 128 && row[i + run] === row[i]) run++
    if (run >= 3) {
      out.push((1 - run) & 255, row[i])
      i += run
      continue
    }
    const start = i
    let lit = 0
    while (i < row.length && lit < 128) {
      if (i + 2 < row.length && row[i] === row[i + 1] && row[i] === row[i + 2]) break
      i++
      lit++
    }
    out.push(lit - 1, ...row.subarray(start, start + lit))
  }
  return Uint8Array.from(out)
}

export function unpackBits(data: Uint8Array, outLen: number): Uint8Array {
  const out = new Uint8Array(outLen)
  let i = 0, o = 0
  while (i < data.length && o < outLen) {
    const h = (data[i++] << 24) >> 24
    if (h >= 0) { out.set(data.subarray(i, i + h + 1), o); i += h + 1; o += h + 1 }
    else if (h > -128) { out.fill(data[i++], o, o + 1 - h); o += 1 - h }
  }
  return out
}

/** Deterministic UUID-like id for a sample. */
export function sampleId(seed: number): string {
  const hex = (k: number) => hashSeed(seed, k).toString(16).padStart(8, '0')
  const a = hex(1), b = hex(2), c = hex(3), d = hex(4)
  return `${a}-${b.slice(0, 4)}-${b.slice(4)}-${c.slice(0, 4)}-${c.slice(4)}${d.slice(0, 4)}`
}

function writeSample(w: Writer, id: string, tip: AbrEntry['tip']) {
  const fill = w.lengthSlot()
  w.u8(id.length)
  w.ascii(id)
  w.u16(1)
  w.u16(0)
  w.u32(3) // VMAL version
  const vmal = w.lengthSlot()
  const rect = () => { w.u32(0); w.u32(0); w.u32(tip.h); w.u32(tip.w) } // top, left, bottom, right
  rect()
  w.u32(56) // channels as in Photoshop's files; only the last is written
  for (let c = 0; c < 55; c++) w.u32(0)
  w.u32(1) // is written
  const ch = w.lengthSlot()
  w.u32(8) // depth
  rect()
  w.u16(8) // depth
  w.u8(1) // RLE
  const rows: Uint8Array[] = []
  for (let y = 0; y < tip.h; y++) rows.push(packBits(tip.bytes.subarray(y * tip.w, (y + 1) * tip.w)))
  for (const r of rows) w.u16(r.length)
  for (const r of rows) w.bytes(r)
  ch()
  w.u32(0) // two trailing unwritten channels (user mask, sheet mask)
  w.u32(0)
  vmal()
  fill()
  w.pad4()
}

// --- descriptors -------------------------------------------------------------------------

type DescValue =
  | { t: 'Objc'; cls: string; items: [string, DescValue][] }
  | { t: 'VlLs'; items: DescValue[] }
  | { t: 'TEXT'; v: string }
  | { t: 'UntF'; unit: string; v: number }
  | { t: 'bool'; v: boolean }
  | { t: 'long'; v: number }
  | { t: 'doub'; v: number }
  | { t: 'enum'; type: string; v: string }

const obj = (cls: string, items: [string, DescValue][]): DescValue => ({ t: 'Objc', cls, items })
const text = (v: string): DescValue => ({ t: 'TEXT', v })
const unit = (u: string, v: number): DescValue => ({ t: 'UntF', unit: u, v })
const bool = (v: boolean): DescValue => ({ t: 'bool', v })
const long = (v: number): DescValue => ({ t: 'long', v })
const doub = (v: number): DescValue => ({ t: 'doub', v })

function key(w: Writer, k: string) {
  if (k.length === 4) { w.u32(0); w.ascii(k) } else { w.u32(k.length); w.ascii(k) }
}
function ustr(w: Writer, v: string) {
  w.u32(v.length + 1)
  for (let i = 0; i < v.length; i++) w.u16(v.charCodeAt(i))
  w.u16(0)
}
function writeDescriptorBody(w: Writer, cls: string, items: [string, DescValue][]) {
  ustr(w, '')
  key(w, cls)
  w.u32(items.length)
  for (const [k, v] of items) { key(w, k); writeValue(w, v) }
}
function writeValue(w: Writer, v: DescValue) {
  w.ascii(v.t)
  switch (v.t) {
    case 'Objc': writeDescriptorBody(w, v.cls, v.items); break
    case 'VlLs': w.u32(v.items.length); for (const x of v.items) writeValue(w, x); break
    case 'TEXT': ustr(w, v.v); break
    case 'UntF': w.ascii(v.unit); w.f64(v.v); break
    case 'bool': w.u8(v.v ? 1 : 0); break
    case 'long': w.u32(v.v); break
    case 'doub': w.f64(v.v); break
    case 'enum': key(w, v.type); key(w, v.v); break
  }
}

/** Photoshop control menu index (bVTy). Hypothesis from the UI order; verify in M2. */
export function controlIndex(c: string): number {
  return ({ off: 0, fade: 1, pressure: 2, tilt: 3, initialDirection: 6, direction: 7 } as Record<string, number>)[c] ?? 0
}

function brVr(control: string, fade: number, jitterPct: number): DescValue {
  return obj('brVr', [['bVTy', long(controlIndex(control))], ['fStp', long(fade)], ['jitter', unit('#Prc', jitterPct)]])
}

/** The brushPreset descriptor for one brush, in the key order Photoshop writes. */
export function presetDescriptor(e: AbrEntry, id: string): DescValue {
  const b = e.brush
  const fade = Math.round(n(b, 'fadeSteps'))
  const scatterOn = n(b, 'scatter') > 0 || n(b, 'count') > 1 || n(b, 'countJitter') > 0
  const items: [string, DescValue][] = [
    ['Nm  ', text(e.name)],
    ['Brsh', obj('sampledBrush', [
      ['Dmtr', unit('#Pxl', Math.round(n(b, 'size')))],
      ['Angl', unit('#Ang', Math.round(n(b, 'angle')))],
      ['Rndn', unit('#Prc', Math.round(n(b, 'roundness') * 100))],
      ['Nm  ', text(e.name)],
      ['Spcn', unit('#Prc', Math.max(1, Math.round(n(b, 'spacing') * 100)))],
      ['Intr', bool(true)],
      ['flipX', bool(on(b, 'flipX'))],
      ['flipY', bool(on(b, 'flipY'))],
      ['sampledData', text(id)],
    ])],
    ['useTipDynamics', bool(true)],
    ['flipX', bool(on(b, 'flipXJitter'))],
    ['flipY', bool(on(b, 'flipYJitter'))],
    ['minimumDiameter', unit('#Prc', Math.round(n(b, 'minDiameter') * 100))],
    ['minimumRoundness', unit('#Prc', Math.round(n(b, 'minRoundness') * 100))],
    ['tiltScale', unit('#Prc', Math.round(n(b, 'tiltScale') * 100))],
    ['szVr', brVr(s(b, 'sizeControl'), fade, Math.round(n(b, 'sizeJitter') * 100))],
    ['angleDynamics', brVr(s(b, 'angleControl'), fade, Math.round(n(b, 'angleJitter') * 100))],
    ['roundnessDynamics', brVr(s(b, 'roundControl'), fade, Math.round(n(b, 'roundJitter') * 100))],
    ['useScatter', bool(scatterOn)],
  ]
  if (scatterOn)
    items.push(
      ['Spcn', unit('#Prc', 100)],
      ['Cnt ', doub(Math.round(n(b, 'count')))],
      ['bothAxes', bool(on(b, 'bothAxes'))],
      ['countDynamics', brVr('off', fade, Math.round(n(b, 'countJitter') * 100))],
      ['scatterDynamics', brVr(s(b, 'scatterControl'), fade, Math.round(n(b, 'scatter') * 100))],
    )
  items.push(
    ['dualBrush', obj('dualBrush', [['useDualBrush', bool(false)]])],
    ['brushGroup', obj('brushGroup', [['useBrushGroup', bool(false)]])],
    ['useTexture', bool(false)],
    ['usePaintDynamics', bool(true)],
    ['prVr', brVr(s(b, 'flowControl'), fade, Math.round(n(b, 'flowJitter') * 100))],
    ['opVr', brVr(s(b, 'opacityControl'), fade, Math.round(n(b, 'opacityJitter') * 100))],
    ['useColorDynamics', bool(false)],
    ['Wtdg', bool(on(b, 'wetEdges'))],
    ['Nose', bool(on(b, 'noise'))],
    ['Rpt ', bool(on(b, 'buildUp'))],
  )
  return obj('brushPreset', items)
}

export function writeAbr(entries: AbrEntry[]): Uint8Array {
  const w = new Writer()
  w.u16(6)
  w.u16(2)
  const ids = entries.map((e, i) => sampleId(hashSeed(i, e.tip.w, e.tip.h, e.tip.bytes.length, e.name.length)))
  // samples
  w.ascii('8BIMsamp')
  const samp = w.lengthSlot()
  entries.forEach((e, i) => writeSample(w, ids[i], e.tip))
  samp()
  w.pad4()
  // patterns (none)
  w.ascii('8BIMpatt')
  w.u32(0)
  // descriptors
  w.ascii('8BIMdesc')
  const desc = w.lengthSlot()
  w.u32(16)
  writeDescriptorBody(w, 'null', [['Brsh', { t: 'VlLs', items: entries.map((e, i) => presetDescriptor(e, ids[i])) }]])
  desc()
  w.pad4()
  return w.done()
}

// --- reader (for tests and for studying Photoshop's own files) -------------------------

export type AbrRead = {
  version: number
  subversion: number
  sections: string[]
  samples: { id: string; w: number; h: number; bytes: Uint8Array }[]
  presets: Record<string, unknown>[]
}

export function readAbr(data: Uint8Array): AbrRead {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let o = 0
  const u8 = () => data[o++]
  const u16 = () => { const v = dv.getUint16(o); o += 2; return v }
  const u32 = () => { const v = dv.getUint32(o); o += 4; return v }
  const str = (k: number) => { let t = ''; for (let i = 0; i < k; i++) t += String.fromCharCode(data[o + i]); o += k; return t }
  const rkey = () => { const k = u32(); return str(k === 0 ? 4 : k) }
  const rustr = () => { const k = u32(); let t = ''; for (let i = 0; i < k; i++) t += String.fromCharCode(u16()); return t.replace(/\0+$/, '') }
  const rval = (): unknown => {
    const t = str(4)
    switch (t) {
      case 'Objc': return rdesc()
      case 'VlLs': { const k = u32(); return Array.from({ length: k }, rval) }
      case 'TEXT': return rustr()
      case 'UntF': { str(4); const v = dv.getFloat64(o); o += 8; return v }
      case 'bool': return u8() !== 0
      case 'long': return dv.getInt32((o += 4) - 4)
      case 'doub': { const v = dv.getFloat64(o); o += 8; return v }
      case 'enum': { rkey(); return rkey() }
      default: throw new Error(`unknown descriptor type ${t} at ${o}`)
    }
  }
  const rdesc = (): Record<string, unknown> => {
    rustr()
    const cls = rkey()
    const k = u32()
    const out: Record<string, unknown> = { _class: cls }
    for (let i = 0; i < k; i++) { const kk = rkey(); out[kk] = rval() }
    return out
  }
  const version = u16()
  const subversion = u16()
  const res: AbrRead = { version, subversion, sections: [], samples: [], presets: [] }
  while (o + 12 <= data.length) {
    const sig = str(4)
    const tag = str(4)
    if (sig !== '8BIM') throw new Error(`bad section signature at ${o - 8}`)
    const len = u32()
    const end = o + len
    res.sections.push(tag)
    if (tag === 'samp') {
      while (o < end) {
        const sl = u32()
        const next = o + sl + ((4 - (sl % 4)) % 4)
        const id = str(u8())
        o += 4 // u16 1, u16 0
        u32() // version
        u32() // vmal length
        o += 16
        const nch = u32()
        let found = false
        for (let c = 0; c < nch && !found; c++) {
          if (u32() === 0) continue
          const clen = u32()
          const cend = o + clen
          u32()
          const top = u32(), left = u32(), bottom = u32(), right = u32()
          u16()
          const comp = u8()
          const w = right - left, h = bottom - top
          let bytes: Uint8Array
          if (comp === 1) {
            const lens = Array.from({ length: h }, u16)
            bytes = new Uint8Array(w * h)
            for (let y = 0; y < h; y++) { bytes.set(unpackBits(data.subarray(o, o + lens[y]), w), y * w); o += lens[y] }
          } else bytes = data.slice(o, o + w * h)
          res.samples.push({ id, w, h, bytes })
          o = cend
          found = true
        }
        o = next
      }
    } else if (tag === 'desc') {
      u32()
      const root = rdesc()
      res.presets = (root.Brsh as Record<string, unknown>[]) ?? []
    }
    o = end + ((4 - (len % 4)) % 4)
  }
  return res
}
