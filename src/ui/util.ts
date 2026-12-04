import { zipOne } from './zip'
import type { Mask } from '../engine/mask'
import { type Canvas, type RGB, toRGBA } from '../engine/raster'

export const hexToRgb = (hex: string): RGB => {
  const v = parseInt(hex.slice(1), 16)
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]
}

/** Draw an engine canvas into an HTML canvas (sizes must match). */
export function blit(el: HTMLCanvasElement | null | undefined, c: Canvas) {
  if (!el) return // the card went away (a new round) while a frame was pending
  if (el.width !== c.w || el.height !== c.h) { el.width = c.w; el.height = c.h }
  const ctx = el.getContext('2d')!
  const img = ctx.createImageData(c.w, c.h)
  toRGBA(c, img.data)
  ctx.putImageData(img, 0, 0)
}

/** Extensions the claude.ai artifact viewer lets a page save (others go inside a .zip there). */
const HOST_SAFE = /\.(png|jpe?g|webp|gif|txt|json|md|zip|svg|pdf|csv|html)$/i

type Saver = { save(r: { filename: string; data: Blob | Uint8Array }): Promise<unknown> }
type Host = { use(name: string): Promise<unknown> }

/**
 * Save a file. Inside a claude.ai artifact the page may not download by itself: it asks the
 * viewer through the `downloads` capability, and types it doesn't allow (.abr) go in a .zip.
 * Elsewhere a normal browser download. Resolves with the name actually offered.
 */
export async function download(name: string, data: Blob): Promise<string> {
  const host = (window as unknown as { claude?: Host }).claude
  if (host?.use) {
    const saver = (await host.use('downloads')) as Saver | null
    if (saver) {
      if (HOST_SAFE.test(name)) { await saver.save({ filename: name, data }); return name }
      const zipName = name.replace(/\.[^.]+$/, '') + '.zip'
      await saver.save({ filename: zipName, data: zipOne(name, new Uint8Array(await data.arrayBuffer())) })
      return zipName
    }
  }
  const url = URL.createObjectURL(data)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  return name
}

/** Greyscale PNG of a mask. `paintIsDark`: black = paint (Photoshop's Define Brush Preset). */
export function maskToPng(m: Mask, paintIsDark: boolean): Promise<Blob> {
  const el = document.createElement('canvas')
  el.width = m.w
  el.height = m.h
  const ctx = el.getContext('2d')!
  const img = ctx.createImageData(m.w, m.h)
  for (let i = 0; i < m.w * m.h; i++) {
    const v = Math.round((paintIsDark ? 1 - m.data[i] : m.data[i]) * 255)
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v
    img.data[i * 4 + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  return new Promise((res) => el.toBlob((b) => res(b!), 'image/png'))
}

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'brush'
