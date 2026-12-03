import { hexToRgb } from './util'

/**
 * Porovnanie farieb tak, ako ich vidí oko: sRGB → CIE Lab (D65) a rozdiel Delta E 2000.
 * ΔE pod 1 je oku nerozoznateľné, do 2 skoro rovnaké, do 5 blízke, nad 10 iná farba.
 */

export interface Lab { L: number; a: number; b: number }

export function hexToLab(hex: string): Lab {
  const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  const [r, g, b] = hexToRgb(hex).map(lin)
  const x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047
  const y = r * 0.2126729 + g * 0.7151522 + b * 0.072175
  const z = (r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  const fx = f(x), fy = f(y), fz = f(z)
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) }
}

export function deltaE2000(p: Lab, q: Lab): number {
  const rad = Math.PI / 180
  const C1 = Math.hypot(p.a, p.b), C2 = Math.hypot(q.a, q.b)
  const Cm = (C1 + C2) / 2
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)))
  const a1 = p.a * (1 + G), a2 = q.a * (1 + G)
  const c1 = Math.hypot(a1, p.b), c2 = Math.hypot(a2, q.b)
  const h = (y: number, x: number) => { if (!x && !y) return 0; const d = Math.atan2(y, x) / rad; return d < 0 ? d + 360 : d }
  const h1 = h(p.b, a1), h2 = h(q.b, a2)
  const dL = q.L - p.L, dC = c2 - c1
  let dh = 0
  if (c1 * c2) { dh = h2 - h1; if (dh > 180) dh -= 360; else if (dh < -180) dh += 360 }
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh / 2) * rad)
  const Lm = (p.L + q.L) / 2, cm = (c1 + c2) / 2
  let hm = h1 + h2
  if (c1 * c2) { hm = Math.abs(h1 - h2) <= 180 ? hm / 2 : (hm + (hm < 360 ? 360 : -360)) / 2 }
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad)
  const dTheta = 30 * Math.exp(-(((hm - 275) / 25) ** 2))
  const Rc = 2 * Math.sqrt(cm ** 7 / (cm ** 7 + 25 ** 7))
  const Sl = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2)
  const Sc = 1 + 0.045 * cm, Sh = 1 + 0.015 * cm * T
  const Rt = -Math.sin(2 * dTheta * rad) * Rc
  return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh))
}

export interface Farba { code: string; hex: string; zdroj?: string }

/** Najbližšie farby k zvolenej, zoradené podľa ΔE 2000. */
export function najblizsie<T extends Farba>(hex: string, list: T[], n = 8): (T & { dE: number })[] {
  const t = hexToLab(hex)
  return list.map((f) => ({ ...f, dE: deltaE2000(t, hexToLab(f.hex)) })).sort((a, b) => a.dE - b.dE).slice(0, n)
}

export const zhoda = (dE: number) => (dE < 1 ? 'rovnaká' : dE < 2 ? 'skoro rovnaká' : dE < 5 ? 'blízka' : dE < 10 ? 'podobná' : 'iná')
