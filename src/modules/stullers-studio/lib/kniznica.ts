import type { Farba } from './farby'
import { load, rgbToHex, save } from './util'

/**
 * Zoznam Pantone farieb na hľadanie najbližšej farby.
 * Dá sa nahrať z exportu Pantone Connect (ASE) alebo z tabuľky (CSV: kód;hex alebo kód;R;G;B).
 * Uloží sa v tomto zariadení.
 */

const KEY = 'stullers-studio.pantone-kniznica'
export const KNIZNICA_EVENT = 'stullers-studio-kniznica'

export const loadKniznica = () => load<Farba[]>(KEY, [])

export function saveKniznica(list: Farba[]) {
  save(KEY, list)
  window.dispatchEvent(new Event(KNIZNICA_EVENT))
}

const pantoneName = (s: string) => {
  const c = s.trim().replace(/\s+/g, ' ')
  return /^pantone/i.test(c) ? c.replace(/^pantone/i, 'PANTONE') : `PANTONE ${c}`
}

/** CSV alebo TXT: „186 C;#c8102e“, „186 C,200,16,46“ alebo s hlavičkou. */
export function parseCsv(text: string): Farba[] {
  const out: Farba[] = []
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split(/[;\t,]/).map((c) => c.trim().replace(/^"|"$/g, ''))
    if (cells.length < 2 || !cells[0]) continue
    const hex = cells.find((c) => /^#?[0-9a-f]{6}$/i.test(c))
    if (hex) { out.push({ code: pantoneName(cells[0]), hex: ('#' + hex.replace('#', '')).toLowerCase(), zdroj: 'zoznam' }); continue }
    const nums = cells.slice(1).map(Number)
    if (nums.length >= 3 && nums.slice(0, 3).every((n) => Number.isFinite(n) && n >= 0 && n <= 255))
      out.push({ code: pantoneName(cells[0]), hex: rgbToHex(nums[0], nums[1], nums[2]), zdroj: 'zoznam' })
  }
  return out
}

/** Adobe Swatch Exchange (ASE), napríklad export knižnice z Pantone Connect alebo Illustratora. */
export function parseAse(buf: ArrayBuffer): Farba[] {
  const v = new DataView(buf)
  if (v.byteLength < 12 || v.getUint32(0) !== 0x41534546) throw new Error('Toto nie je súbor ASE.')
  const blocks = v.getUint32(8)
  const out: Farba[] = []
  let o = 12
  for (let i = 0; i < blocks && o + 6 <= v.byteLength; i++) {
    const type = v.getUint16(o), len = v.getUint32(o + 2)
    const start = o + 6
    if (type === 0x0001) {
      const nameLen = v.getUint16(start)
      let name = ''
      for (let k = 0; k < nameLen - 1; k++) name += String.fromCharCode(v.getUint16(start + 2 + k * 2))
      let p = start + 2 + nameLen * 2
      const model = String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3)).trim()
      p += 4
      const f = (k: number) => v.getFloat32(p + k * 4)
      let hex: string | null = null
      if (model === 'RGB') hex = rgbToHex(f(0) * 255, f(1) * 255, f(2) * 255)
      else if (model === 'CMYK') { const k = f(3); hex = rgbToHex(255 * (1 - f(0)) * (1 - k), 255 * (1 - f(1)) * (1 - k), 255 * (1 - f(2)) * (1 - k)) }
      else if (model === 'Gray') hex = rgbToHex(f(0) * 255, f(0) * 255, f(0) * 255)
      else if (model === 'LAB') {
        // Lab (D50) → približne sRGB
        const L = f(0) * 100, a = f(1), b = f(2)
        const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200
        const inv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27))
        const X = inv(fx) * 0.9642, Y = inv(fy), Z = inv(fz) * 0.8249
        const r = 3.1339 * X - 1.6169 * Y - 0.4906 * Z, g = -0.9788 * X + 1.9161 * Y + 0.0335 * Z, bb = 0.0719 * X - 0.2290 * Y + 1.4052 * Z
        const gam = (c: number) => 255 * Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))
        hex = rgbToHex(gam(r), gam(g), gam(bb))
      }
      if (hex && name) out.push({ code: pantoneName(name), hex, zdroj: 'zoznam' })
    }
    o = start + len
  }
  return out
}

export async function importKniznica(file: File): Promise<number> {
  const list = /\.ase$/i.test(file.name) ? parseAse(await file.arrayBuffer()) : parseCsv(await file.text())
  if (!list.length) throw new Error('V súbore som nenašiel žiadne farby.')
  const map = new Map(loadKniznica().map((f) => [f.code, f]))
  for (const f of list) map.set(f.code, f)
  saveKniznica([...map.values()])
  return list.length
}
