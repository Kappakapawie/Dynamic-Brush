import { describe, expect, it } from 'vitest'
import { materialBrush } from '../src/engine/brush'
import { packBits, readAbr, unpackBits, writeAbr } from '../src/engine/abr'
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
    expect(read.sections).toEqual(['samp', 'patt', 'desc'])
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
