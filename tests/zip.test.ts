import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, zipOne } from '../src/ui/zip'

describe('zipOne', () => {
  it('crc32 matches the known value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
  it('makes a zip that unzip reads back byte for byte', () => {
    const data = new Uint8Array(5000).map((_, i) => (i * 37) & 255)
    const dir = mkdtempSync(join(tmpdir(), 'zip-'))
    writeFileSync(join(dir, 'b.zip'), zipOne('my-brush.abr', data))
    execFileSync('python3', ['-c', `import zipfile;z=zipfile.ZipFile('${join(dir, 'b.zip')}');assert z.testzip() is None;z.extractall('${dir}')`])
    expect(new Uint8Array(readFileSync(join(dir, 'my-brush.abr')))).toEqual(data)
  })
})
