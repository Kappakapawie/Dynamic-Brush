import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { materialBrush } from '../src/engine/material'
import { controlIndex, packBits, readAbr, unpackBits, writeAbr } from '../src/engine/abr'
import { abrEntry } from '../src/engine/export'
import { toBytes } from '../src/engine/mask'
import { croppedTip, tipRecipe } from '../src/engine/tip'

const entry = (id: string, name: string) => {
  const brush = materialBrush(id)
  const t = croppedTip(tipRecipe(brush))
  return { name, brush, tip: { w: t.w, h: t.h, bytes: toBytes(t) } }
}

describe('PackBits', () => {
  it('round-trips runs and literals', () => {
    const row = Uint8Array.from([0, 0, 0, 0, 5, 6, 7, 7, 7, 7, 7, 1, 2, ...new Array(300).fill(9)])
    expect(Array.from(unpackBits(packBits(row), row.length))).toEqual(Array.from(row))
  })

  it('matches the textbook example (Apple TN1023)', () => {
    const raw = Uint8Array.from([0xaa, 0xaa, 0xaa, 0x80, 0x00, 0x2a, 0xaa, 0xaa, 0xaa, 0xaa, 0x80, 0x00, 0x2a, 0x22, 0xaa, 0xaa, 0xaa, 0xaa, 0xaa, 0xaa, 0xaa, 0xaa, 0xaa, 0xaa])
    // decoding the published packed form gives the raw bytes
    const packed = Uint8Array.from([0xfe, 0xaa, 0x02, 0x80, 0x00, 0x2a, 0xfd, 0xaa, 0x03, 0x80, 0x00, 0x2a, 0x22, 0xf7, 0xaa])
    expect(Array.from(unpackBits(packed, raw.length))).toEqual(Array.from(raw))
  })
})

describe('writeAbr', () => {
  const entries = [entry('charcoal', 'DB Charcoal'), entry('spray', 'DB Spray')]
  const file = writeAbr(entries)
  const read = readAbr(file)

  it('writes a version 6.2 file with samp, patt and desc sections', () => {
    expect([read.version, read.subversion]).toEqual([6, 2])
    expect(read.sections).toEqual(['samp', 'patt', 'desc', 'phry'])
    expect(file.length % 4).toBe(0)
  })

  it('stores every tip bitmap losslessly', () => {
    expect(read.samples).toHaveLength(2)
    read.samples.forEach((smp, i) => {
      expect([smp.w, smp.h]).toEqual([entries[i].tip.w, entries[i].tip.h])
      expect(Array.from(smp.bytes)).toEqual(Array.from(entries[i].tip.bytes))
    })
  })

  it('links each preset to its sample and carries the settings', () => {
    expect(read.presets).toHaveLength(2)
    read.presets.forEach((p, i) => {
      const tip = p.Brsh as Record<string, unknown>
      expect(p._class).toBe('brushPreset')
      expect(p['Nm  ']).toBe(entries[i].name)
      expect(tip._class).toBe('sampledBrush')
      expect(tip.sampledData).toBe(read.samples[i].id)
      expect(tip.Dmtr).toBe(entries[i].brush.size)
      expect(tip.Spcn).toBe(Math.round((entries[i].brush.spacing as number) * 100))
    })
    // spray scatters with count 3
    expect(read.presets[1].useScatter).toBe(true)
    expect(read.presets[1]['Cnt ']).toBe(3)
  })
})

type Obj = Record<string, unknown>
const ref = readAbr(new Uint8Array(readFileSync(new URL('./fixtures/ps-texture-dual-colour.abr', import.meta.url))))
const refPreset = ref.presets[0]

/** Keys in order, recursively, for comparing layout with Photoshop's own file. */
function layout(o: Obj): unknown {
  return Object.entries(o).filter(([k]) => k !== '_class').map(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? [k, layout(v as Obj)] : k))
}

describe('Photoshop reference brush (texture, dual brush, colour dynamics)', () => {
  it('reads the dual tip, the pattern and the new sections', () => {
    expect(ref.sections).toEqual(['samp', 'patt', 'desc', 'phry'])
    expect(ref.samples).toHaveLength(2)
    expect(ref.patterns).toHaveLength(1)
    expect([ref.patterns[0].w, ref.patterns[0].h, ref.patterns[0].mode]).toEqual([500, 500, 3])
    const dual = refPreset.dualBrush as Obj
    expect(dual.useDualBrush).toBe(true)
    expect(ref.samples.map((x) => x.id)).toContain((dual.Brsh as Obj).sampledData)
    expect((refPreset.Txtr as Obj).Idnt).toBe(ref.patterns[0].id)
    expect(refPreset.textureBlendMode).toBe('Hght')
    expect(dual.BlnM).toBe('Ovrl')
  })
})

describe('full export', () => {
  const brush = {
    ...materialBrush('charcoal'),
    grainOn: true, grainMode: 'height', grainDepth: 0.17, grainScale: 0.8, grainContrast: 0.3,
    dualOn: true, dualMode: 'overlay', dualCount: 4, dualScatter: 1.97,
    colorOn: true, hueJitter: 0.035, satJitter: 0.07, briJitter: 0.03,
    blendMode: 'multiply', opacity: 0.8, flow: 0.6,
  }
  const e = abrEntry('Full', brush)
  const read = readAbr(writeAbr([e, entry('ink', 'Plain ink')]))
  const p = read.presets[0]

  it('has the same key layout as the Photoshop reference', () => {
    expect(layout(p)).toEqual(layout(refPreset))
  })

  it('stores the break-up tip and the grain pattern and links them', () => {
    expect(read.samples).toHaveLength(3) // dual + main for the first brush, main for ink
    const dual = p.dualBrush as Obj
    const dualSample = read.samples.find((x) => x.id === (dual.Brsh as Obj).sampledData)!
    expect(Array.from(dualSample.bytes)).toEqual(Array.from(e.dual!.bytes))
    expect(read.patterns).toHaveLength(1)
    expect((p.Txtr as Obj).Idnt).toBe(read.patterns[0].id)
    expect(Array.from(read.patterns[0].bytes)).toEqual(Array.from(e.pattern!.bytes))
  })

  it('carries the bred values', () => {
    expect(p.textureBlendMode).toBe('Hght')
    expect(p.textureDepth).toBe(17)
    expect(p.textureScale).toBe(120)
    expect(p.textureContrast).toBe(30)
    expect((p.dualBrush as Obj).BlnM).toBe('Ovrl')
    expect((p.dualBrush as Obj)['Cnt ']).toBe(4)
    expect(((p.dualBrush as Obj).scatterDynamics as Obj).jitter).toBe(197)
    expect([p['H   '], p.Strt, p.Brgh]).toEqual([7, 7, 3])
    const tool = p.toolOptions as Obj
    expect([tool['Md  '], tool.Opct, tool.flow]).toEqual(['Mltp', 80, 60])
  })

  it('uses 36-character ids like Photoshop', () => {
    for (const x of [...read.samples, ...read.patterns]) expect(x.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  })

  it('writes a brush without grain, break-up or colour with them off', () => {
    const plain = read.presets[1]
    expect(plain.useTexture).toBe(false)
    expect((plain.dualBrush as Obj).useDualBrush).toBe(false)
    expect(plain.useColorDynamics).toBe(false)
  })
})

describe('control index (bVTy)', () => {
  it('uses the values Photoshop showed for our test brushes', () => {
    // pressure: size/opacity pen test; 6: "DB Angle initial direction" (written as 6) showed Direction
    expect([controlIndex('off'), controlIndex('fade'), controlIndex('pressure'), controlIndex('direction')]).toEqual([0, 1, 2, 6])
    expect(controlIndex('initialDirection')).toBe(7)
  })
})
