/** Shared helpers for Stullers studio (formats, Slovak typography, downloads, storage). */

export interface OutFormat { id: string; name: string; w: number; h: number }

/** Output sizes Peter uses for animations and mockups. */
export const FORMATS: OutFormat[] = [
  { id: 'ig', name: 'Instagram post', w: 1280, h: 1600 },
  { id: 'igs', name: 'Instagram story', w: 1280, h: 2275 },
  { id: 'desktop', name: 'Desktop', w: 3840, h: 2400 },
]

/** Slovak typography: single-letter words (a, v, z, s, k, o, u, i) stay with the next word. */
export const nb = (s: string) => s.replace(/(^|[\s(])([aiouvzskAIOUVZSK])\s+/g, '$1$2 ')

/** Date as "2. 12. 2026". */
export const skDate = (t: number | Date) => {
  const d = new Date(t)
  return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}`
}

/** Time as "14:05". */
export const skTime = (t: number) => {
  const d = new Date(t)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Duration as "1 h 05 min" (or "4 min" / "35 s"). */
export const dur = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h) return `${h} h ${String(m).padStart(2, '0')} min`
  if (m) return `${m} min`
  return `${s} s`
}

/** Running clock as "1:05:09". */
export const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** Easy ease (cubic-bezier 0.42, 0, 0.58, 1), the same curve the studios use everywhere. */
export const ease = (t: number) => {
  const x = Math.min(1, Math.max(0, t))
  // Solve the bezier for x, then return y. A few Newton steps are plenty.
  let u = x
  for (let i = 0; i < 6; i++) {
    const bx = 3 * (1 - u) * (1 - u) * u * 0.42 + 3 * (1 - u) * u * u * 0.58 + u * u * u
    const dx = 3 * (1 - u) * (1 - u) * 0.42 + 6 * (1 - u) * u * (0.58 - 0.42) + 3 * u * u * (1 - 0.58)
    if (Math.abs(dx) < 1e-6) break
    u -= (bx - x) / dx
    u = Math.min(1, Math.max(0, u))
  }
  return 3 * (1 - u) * u * u + u * u * u
}

/** A project can listen to downloads, so tool outputs are also saved into it (see lib/projekty.ts). */
let afterDownload: ((blob: Blob, name: string) => void) | null = null
export const onDownload = (fn: ((blob: Blob, name: string) => void) | null) => { afterDownload = fn }

export function download(blob: Blob, name: string, keep = true) {
  if (keep) afterDownload?.(blob, name)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export const canvasBlob = (c: HTMLCanvasElement, type = 'image/png') =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('export'))), type))

/** Safe file name from a title: "Logo Divo" -> "logo-divo". */
export const slug = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'subor'

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch { return fallback }
}

export function save(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage full or blocked */ }
}

export const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Obrázok sa nepodarilo načítať.'))
    img.src = src
  })

export const hexToRgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const n = parseInt(full, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export const rgbToHex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
