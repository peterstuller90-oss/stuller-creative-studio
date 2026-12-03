import { rgbToHex } from './util'

/**
 * Technická analýza podkladu: spraví ju appka sama hneď po nahratí, bez AI a zadarmo.
 * Výsledok (tech) a malý náhľad (data URL ~30 KB) sa ukladajú do Supabase k projektu.
 */

export type Druh = 'vektor' | 'psd' | 'obrazok' | 'pdf' | 'text' | 'video' | 'iny'

export interface Tech {
  druh: Druh
  /** Krátky popis: „SVG · 1200 × 800 · 6 farieb“. */
  zhrnutie: string
  /** Fakty, napríklad „pri 300 DPI max 10 × 7 cm“. */
  info: string[]
  /** Upozornenia, na ktoré treba dať pozor. */
  pozor: string[]
  farby?: string[]
  sirka?: number
  vyska?: number
  /** Začiatok textu pri textových podkladoch (zadanie, informácie). */
  text?: string
}

const cm = (px: number, dpi: number) => (px / dpi * 2.54).toFixed(1).replace('.', ',')
export const mb = (b: number) => (b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB')

export function druhOf(name: string, type: string): Druh {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'svg' || type === 'image/svg+xml' || ext === 'eps') return 'vektor'
  if (ext === 'psd' || ext === 'psb') return 'psd'
  if (ext === 'ai' || ext === 'pdf' || type === 'application/pdf') return 'pdf'
  if (type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'heic', 'tif', 'tiff', 'gif'].includes(ext)) return 'obrazok'
  if (type.startsWith('video/') || ['mp4', 'mov', 'webm'].includes(ext)) return 'video'
  if (type.startsWith('text/') || ['txt', 'md', 'csv', 'rtf'].includes(ext)) return 'text'
  return 'iny'
}

/** Najčastejšie farby obrázka (zjednodušené na 32 odtieňov na kanál). */
function dominant(ctx: CanvasRenderingContext2D, w: number, h: number, n = 6): string[] {
  const d = ctx.getImageData(0, 0, w, h).data
  const count = new Map<number, [number, number, number, number]>()
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue
    const key = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3)
    const c = count.get(key) ?? [0, 0, 0, 0]
    c[0] += d[i]; c[1] += d[i + 1]; c[2] += d[i + 2]; c[3]++
    count.set(key, c)
  }
  return [...count.values()].sort((a, b) => b[3] - a[3]).slice(0, n).map(([r, g, b, k]) => rgbToHex(r / k, g / k, b / k))
}

/** JPEG so 4 kanálmi je CMYK (prehliadač ho často zobrazí zle). */
async function jpegChannels(file: Blob): Promise<number | null> {
  const b = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer())
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue }
    const m = b[i + 1]
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return b[i + 9]
    i += 2 + ((b[i + 2] << 8) | b[i + 3])
  }
  return null
}

function printInfo(w: number, h: number, info: string[], pozor: string[]) {
  info.push(`Pri 300 DPI max ${cm(w, 300)} × ${cm(h, 300)} cm, pri 150 DPI ${cm(w, 150)} × ${cm(h, 150)} cm.`)
  const long = Math.max(w, h)
  if (long < 1240) pozor.push('Malé rozlíšenie: na tlač stačí najviac na A6 (pri 300 DPI). Na web je v poriadku.')
  else if (long < 3508) pozor.push(`Na A4 pri 300 DPI to nestačí (treba 3508 px na dlhšej strane, má ${long} px).`)
}

/** Malý náhľad do Supabase: JPEG, dlhšia strana 320 px. */
export function nahlad(src: CanvasImageSource, w: number, h: number, max = 320): string {
  const k = Math.min(1, max / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k))
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(src, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.6)
}

const loadImg = (blob: Blob) => new Promise<HTMLImageElement>((resolve, reject) => {
  const url = URL.createObjectURL(blob)
  const img = new Image()
  img.onload = () => { resolve(img); setTimeout(() => URL.revokeObjectURL(url), 1000) }
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('obrazok')) }
  img.src = url
})

async function rasterColors(src: CanvasImageSource, w: number, h: number) {
  const k = Math.min(1, 96 / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k))
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(src, 0, 0, c.width, c.height)
  return dominant(ctx, c.width, c.height)
}

function svgFacts(text: string, info: string[], pozor: string[]) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const svg = doc.documentElement
  const vb = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number)
  const w = vb.length === 4 && vb[2] ? vb[2] : parseFloat(svg.getAttribute('width') ?? '') || 0
  const h = vb.length === 4 && vb[3] ? vb[3] : parseFloat(svg.getAttribute('height') ?? '') || 0
  const texts = doc.querySelectorAll('text').length
  if (texts) {
    const fonts = new Set<string>()
    doc.querySelectorAll('text, tspan').forEach((t) => {
      const f = t.getAttribute('font-family') ?? /font-family:\s*([^;"]+)/.exec(t.getAttribute('style') ?? '')?.[1]
      if (f) fonts.add(f.replace(/['"]/g, '').trim())
    })
    const css = [...text.matchAll(/font-family:\s*([^;}"]+)/g)].map((m) => m[1].replace(/['"]/g, '').trim())
    css.forEach((f) => fonts.add(f))
    pozor.push(`Text nie je v krivkách (${texts}×${fonts.size ? ', písmo: ' + [...fonts].slice(0, 4).join(', ') : ''}). Pred tlačou daj Create Outlines.`)
  }
  const strokes = (text.match(/stroke-width|stroke="(?!none)/g) ?? []).length
  if (strokes) pozor.push('Má obrysy (strokes): pri zmene veľkosti zapni Scale Strokes & Effects, alebo ich daj Expand.')
  const images = doc.querySelectorAll('image').length
  if (images) pozor.push(`Obsahuje ${images} vložený bitmapový obrázok, to nie je čistý vektor.`)
  const groups = doc.querySelectorAll('g').length
  const shapes = doc.querySelectorAll('path, rect, circle, ellipse, polygon, polyline, line').length
  info.push(`Tvary: ${shapes}, skupiny: ${groups}.`)
  const colors = new Set<string>()
  for (const m of text.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
    const hx = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1]
    colors.add('#' + hx.toLowerCase())
  }
  if (/linearGradient|radialGradient/.test(text)) info.push('Používa prechody (gradienty), pri sieťotlači treba rastrovať.')
  return { w, h, colors: [...colors] }
}

interface PsdNodeLite { name?: string; children?: PsdNodeLite[]; text?: { style?: { font?: { name?: string } } }; hidden?: boolean }

export async function analyzuj(file: File): Promise<{ tech: Tech; nahlad: string | null }> {
  const druh = druhOf(file.name, file.type)
  const info: string[] = [mb(file.size)]
  const pozor: string[] = []
  let zhrnutie = file.name.split('.').pop()?.toUpperCase() ?? ''
  let farby: string[] | undefined, sirka: number | undefined, vyska: number | undefined, text: string | undefined
  let thumb: string | null = null

  try {
    if (druh === 'vektor' && /svg$/i.test(file.name)) {
      const src = await file.text()
      const f = svgFacts(src, info, pozor)
      sirka = Math.round(f.w); vyska = Math.round(f.h)
      farby = f.colors.slice(0, 12)
      zhrnutie = `SVG${sirka ? ` · ${sirka} × ${vyska}` : ''} · farby: ${f.colors.length}`
      if (f.colors.length > 6) info.push('Veľa farieb: na sieťotlač ich bude treba zredukovať.')
      const img = await loadImg(new Blob([src], { type: 'image/svg+xml' })).catch(() => null)
      if (img) thumb = nahlad(img, img.naturalWidth || 320, img.naturalHeight || 320)
    } else if (druh === 'obrazok') {
      const img = await loadImg(file)
      sirka = img.naturalWidth; vyska = img.naturalHeight
      farby = await rasterColors(img, sirka, vyska)
      const ch = /jpe?g$/i.test(file.name) || file.type === 'image/jpeg' ? await jpegChannels(file) : null
      const mode = ch === 4 ? 'CMYK' : ch === 1 ? 'odtiene sivej' : 'RGB'
      zhrnutie = `${zhrnutie} · ${sirka} × ${vyska} px · ${mode}`
      if (ch === 4) pozor.push('JPEG v CMYK: na web ho preveď do RGB, inak sa farby zobrazia zle.')
      if (/png$/i.test(file.name)) info.push('PNG môže mať priehľadné pozadie, vhodné na mockup.')
      printInfo(sirka, vyska, info, pozor)
      thumb = nahlad(img, sirka, vyska)
    } else if (druh === 'psd') {
      const { readPsd } = await import('ag-psd')
      const psd = readPsd(await file.arrayBuffer(), { skipLayerImageData: true, skipThumbnail: true }) as {
        width: number; height: number; colorMode?: number; bitsPerChannel?: number; children?: PsdNodeLite[]; canvas?: HTMLCanvasElement
      }
      sirka = psd.width; vyska = psd.height
      const modes: Record<number, string> = { 1: 'odtiene sivej', 3: 'RGB', 4: 'CMYK', 7: 'multikanál', 9: 'Lab' }
      let layers = 0, texts = 0
      const fonts = new Set<string>()
      const walk = (n: PsdNodeLite[] = []) => n.forEach((c) => {
        layers++
        if (c.text) { texts++; const f = c.text.style?.font?.name; if (f) fonts.add(f) }
        walk(c.children)
      })
      walk(psd.children)
      zhrnutie = `PSD · ${sirka} × ${vyska} px · ${modes[psd.colorMode ?? 3] ?? 'iný režim'} · vrstvy: ${layers}`
      if (psd.bitsPerChannel && psd.bitsPerChannel !== 8) info.push(`${psd.bitsPerChannel} bitov na kanál.`)
      if (texts) pozor.push(`Textové vrstvy: ${texts}${fonts.size ? ' (' + [...fonts].slice(0, 4).join(', ') + ')' : ''}: over, či máš písma.`)
      if (psd.colorMode === 4) info.push('CMYK: pripravené na tlač, na web treba RGB.')
      printInfo(sirka, vyska, info, pozor)
      if (psd.canvas) { thumb = nahlad(psd.canvas, sirka, vyska); farby = await rasterColors(psd.canvas, sirka, vyska) }
    } else if (druh === 'text') {
      text = (await file.slice(0, 4000).text()).trim()
      zhrnutie = `Text · slová: ${text.split(/\s+/).length}`
    } else if (druh === 'pdf') {
      zhrnutie = /\.ai$/i.test(file.name) ? 'Illustrator (AI)' : 'PDF'
      info.push('Otvor v Illustratore alebo Acrobate. Na náhľad ho ulož aj ako SVG alebo PNG.')
    } else if (druh === 'video') {
      zhrnutie = `Video · ${zhrnutie}`
    }
  } catch {
    pozor.push('Súbor sa nepodarilo celý prečítať, môže byť poškodený alebo v nepodporovanom formáte.')
  }

  return { tech: { druh, zhrnutie, info, pozor, farby, sirka, vyska, text }, nahlad: thumb }
}

/** Náhľad do priečinka „web size“: JPEG, dlhšia strana najviac 2000 px. */
export async function webSize(blob: Blob): Promise<Blob | null> {
  const img = await loadImg(blob).catch(() => null)
  if (!img) return null
  const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight))
  const c = document.createElement('canvas')
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return new Promise((r) => c.toBlob((b) => r(b), 'image/jpeg', 0.82))
}

/** Malý náhľad z hotového výstupu (obrázok alebo video). */
export async function nahladVystupu(blob: Blob): Promise<string | null> {
  if (blob.type.startsWith('image/')) {
    const img = await loadImg(blob).catch(() => null)
    return img ? nahlad(img, img.naturalWidth, img.naturalHeight) : null
  }
  if (blob.type.startsWith('video/')) {
    const url = URL.createObjectURL(blob)
    try {
      const v = document.createElement('video')
      v.muted = true; v.playsInline = true; v.src = url
      await new Promise<void>((res, rej) => { v.onloadeddata = () => res(); v.onerror = () => rej(new Error('video')) })
      v.currentTime = Math.min(1, (v.duration || 2) / 2)
      await new Promise<void>((res) => { v.onseeked = () => res(); setTimeout(res, 1500) })
      return nahlad(v, v.videoWidth, v.videoHeight)
    } catch { return null } finally { URL.revokeObjectURL(url) }
  }
  return null
}
