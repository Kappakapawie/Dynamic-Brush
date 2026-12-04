/** A minimal ZIP writer (stored, no compression): wraps one file so hosts that only allow .zip can save it. */
const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(b: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export function zipOne(name: string, data: Uint8Array): Uint8Array {
  const fname = new TextEncoder().encode(name)
  const crc = crc32(data), size = data.length
  const local = new Uint8Array(30 + fname.length)
  const lv = new DataView(local.buffer)
  lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true)
  lv.setUint16(8, 0, true); lv.setUint16(10, 0, true); lv.setUint16(12, 0x21, true)
  lv.setUint32(14, crc, true); lv.setUint32(18, size, true); lv.setUint32(22, size, true)
  lv.setUint16(26, fname.length, true); lv.setUint16(28, 0, true); local.set(fname, 30)
  const central = new Uint8Array(46 + fname.length)
  const cv = new DataView(central.buffer)
  cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true)
  cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true)
  cv.setUint32(16, crc, true); cv.setUint32(20, size, true); cv.setUint32(24, size, true)
  cv.setUint16(28, fname.length, true); cv.setUint32(42, 0, true); central.set(fname, 46)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, 1, true); ev.setUint16(10, 1, true)
  ev.setUint32(12, central.length, true); ev.setUint32(16, local.length + size, true)
  const out = new Uint8Array(local.length + size + central.length + end.length)
  out.set(local, 0); out.set(data, local.length); out.set(central, local.length + size)
  out.set(end, local.length + size + central.length)
  return out
}
