import { useState } from 'react'
import { usePalette } from '../lib/palette'
import { canvasBlob, download, hexToRgb, loadImage, nb, rgbToHex, slug } from '../lib/util'

/** Print preparation: color separations for screen printing + a checklist of EU print standards. */

interface Ink { name: string; hex: string }
interface Film { ink: Ink; url: string; blob: Blob; coverage: number }

const MAX_SIDE = 4000
const MARGIN = 80

const dist = (a: number[], r: number, g: number, b: number) => {
  const dr = a[0] - r, dg = a[1] - g, db = a[2] - b
  return 2 * dr * dr + 4 * dg * dg + 3 * db * db
}

/** Finds `k` ink colors in the picture; the paper / shirt color is fixed so it never becomes an ink. */
function findInks(data: Uint8ClampedArray, k: number, paper: number[]): number[][] {
  const samples: number[][] = []
  const step = Math.max(1, Math.floor(data.length / 4 / 30000))
  for (let i = 0; i < data.length; i += 4 * step) if (data[i + 3] >= 128) samples.push([data[i], data[i + 1], data[i + 2]])
  if (!samples.length) return []
  const centers: number[][] = [paper]
  while (centers.length < k + 1) {
    // Farthest-point start, so small accent colors are not swallowed.
    let best = samples[0], bestD = -1
    for (const s of samples) {
      const d = Math.min(...centers.map((c) => dist(c, s[0], s[1], s[2])))
      if (d > bestD) { bestD = d; best = s }
    }
    centers.push([...best])
  }
  for (let it = 0; it < 12; it++) {
    const sum = centers.map(() => [0, 0, 0, 0])
    for (const s of samples) {
      let ci = 0, cd = Infinity
      centers.forEach((c, j) => { const d = dist(c, s[0], s[1], s[2]); if (d < cd) { cd = d; ci = j } })
      const t = sum[ci]; t[0] += s[0]; t[1] += s[1]; t[2] += s[2]; t[3]++
    }
    for (let j = 1; j < centers.length; j++) if (sum[j][3]) centers[j] = [sum[j][0] / sum[j][3], sum[j][1] / sum[j][3], sum[j][2] / sum[j][3]]
  }
  return centers.slice(1)
}

/** One film: black where the ink prints, registration marks around, label below. */
function drawFilm(mask: Uint8Array, w: number, h: number, label: string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w + MARGIN * 2
  c.height = h + MARGIN * 2 + 40
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  const img = ctx.createImageData(w, h)
  for (let i = 0; i < mask.length; i++) {
    const v = mask[i] ? 0 : 255
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255
  }
  ctx.putImageData(img, MARGIN, MARGIN)
  ctx.strokeStyle = '#000'
  ctx.lineWidth = 2
  const mark = (x: number, y: number) => {
    ctx.beginPath(); ctx.arc(x, y, 14, 0, Math.PI * 2); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(x - 24, y); ctx.lineTo(x + 24, y); ctx.moveTo(x, y - 24); ctx.lineTo(x, y + 24); ctx.stroke()
  }
  const cx = MARGIN + w / 2, cy = MARGIN + h / 2
  mark(cx, MARGIN / 2); mark(cx, MARGIN + h + MARGIN / 2); mark(MARGIN / 2, cy); mark(MARGIN + w + MARGIN / 2, cy)
  ctx.fillStyle = '#000'
  ctx.font = '500 24px Barlow, sans-serif'
  ctx.fillText(label, MARGIN, c.height - 16)
  return c
}

function Separations() {
  const [palette] = usePalette()
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [fileName, setFileName] = useState('')
  const [mode, setMode] = useState<'auto' | 'pantone'>('auto')
  const [count, setCount] = useState(3)
  const [picked, setPicked] = useState<string[]>([])
  const [paper, setPaper] = useState('#ffffff')
  const [underbase, setUnderbase] = useState(false)
  const [inks, setInks] = useState<Ink[]>([])
  const [films, setFilms] = useState<Film[]>([])
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const open = async (f: File | undefined) => {
    if (!f) return
    setError(''); setFilms([]); setPreview(''); setInks([])
    try {
      const url = URL.createObjectURL(f)
      setImg(await loadImage(url))
      setFileName(f.name.replace(/\.[^.]+$/, ''))
    } catch (e) { setError((e as Error).message) }
  }

  const run = async () => {
    if (!img) return
    setBusy(true); setError('')
    await new Promise((r) => setTimeout(r, 30))
    try {
      const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
      const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale)
      const c = document.createElement('canvas')
      c.width = w; c.height = h
      const ctx = c.getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(img, 0, 0, w, h)
      const data = ctx.getImageData(0, 0, w, h).data
      const paperRgb = hexToRgb(paper)

      let list: Ink[]
      if (mode === 'pantone') {
        list = palette.filter((s) => picked.includes(s.id)).map((s) => ({ name: s.code, hex: s.hex }))
        if (!list.length) throw new Error('Vyber aspoň jednu Pantone farbu.')
      } else {
        const found = findInks(data, count, paperRgb)
        // Keep names Peter already typed when he runs it again.
        list = found.map((rgb, i) => ({ name: inks[i]?.name || `Farba ${i + 1}`, hex: rgbToHex(rgb[0], rgb[1], rgb[2]) }))
      }
      const centers = [paperRgb, ...list.map((k) => hexToRgb(k.hex))]
      const masks = list.map(() => new Uint8Array(w * h))
      const out = ctx.createImageData(w, h)
      for (let p = 0, i = 0; p < w * h; p++, i += 4) {
        let ci = 0
        if (data[i + 3] >= 128) {
          let cd = Infinity
          for (let j = 0; j < centers.length; j++) { const d = dist(centers[j], data[i], data[i + 1], data[i + 2]); if (d < cd) { cd = d; ci = j } }
        }
        if (ci > 0) masks[ci - 1][p] = 1
        const col = centers[ci]
        out.data[i] = col[0]; out.data[i + 1] = col[1]; out.data[i + 2] = col[2]; out.data[i + 3] = 255
      }
      ctx.putImageData(out, 0, 0)
      setPreview(URL.createObjectURL(await canvasBlob(c)))

      const all: { ink: Ink; mask: Uint8Array }[] = list.map((ink, i) => ({ ink, mask: masks[i] }))
      if (underbase) {
        // White underbase for dark shirts: everywhere any ink prints.
        const base = new Uint8Array(w * h)
        for (const m of masks) for (let p = 0; p < m.length; p++) if (m[p]) base[p] = 1
        all.unshift({ ink: { name: 'Podtlač biela', hex: '#ffffff' }, mask: base })
      }
      const made: Film[] = []
      for (const [n, f] of all.entries()) {
        const blob = await canvasBlob(drawFilm(f.mask, w, h, `${fileName} · ${n + 1}/${all.length} · ${f.ink.name}`))
        const coverage = f.mask.reduce((s, v) => s + v, 0) / (w * h)
        made.push({ ink: f.ink, blob, url: URL.createObjectURL(blob), coverage })
      }
      setInks(list)
      setFilms(made)
    } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }

  const downloadAll = async () => {
    for (const [n, f] of films.entries()) {
      download(f.blob, `${slug(fileName)}-${n + 1}-${slug(f.ink.name)}.png`)
      await new Promise((r) => setTimeout(r, 400))
    }
  }

  return (
    <div className="ss-stack">
      <p className="ss-muted">{nb('Nahraj obrázok (PNG alebo JPG). Appka ho rozdelí na farby a pre každú farbu pripraví čiernobiely film s registračnými krížikmi. Najlepšie fungujú ilustrácie s plnými farbami.')}</p>
      <label className="ss-drop">
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => open(e.target.files?.[0])} />
        {img ? <img src={img.src} alt="" /> : <span>Vybrať obrázok</span>}
      </label>

      {img && (
        <div className="ss-card">
          <div className="ss-seg">
            <button className={mode === 'auto' ? 'on' : ''} onClick={() => setMode('auto')}>Farby z obrázka</button>
            <button className={mode === 'pantone' ? 'on' : ''} onClick={() => setMode('pantone')}>Moje Pantone</button>
          </div>
          {mode === 'auto' ? (
            <label className="ss-field">
              <span>Počet farieb: {count}</span>
              <input type="range" min={1} max={8} value={count} onChange={(e) => setCount(+e.target.value)} />
            </label>
          ) : palette.length ? (
            <div className="ss-picks">
              {palette.map((s) => (
                <label key={s.id} className={picked.includes(s.id) ? 'on' : ''}>
                  <input type="checkbox" checked={picked.includes(s.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, s.id] : picked.filter((x) => x !== s.id))} />
                  <span className="ss-chip sm" style={{ background: s.hex }} />{s.code}
                </label>
              ))}
            </div>
          ) : <p className="ss-muted">{nb('Najprv si pridaj farby v časti Pantone.')}</p>}
          <div className="ss-grid2">
            <label className="ss-field">
              <span>Farba papiera / textilu</span>
              <input type="color" value={paper} onChange={(e) => setPaper(e.target.value)} />
            </label>
            <label className="ss-check">
              <input type="checkbox" checked={underbase} onChange={(e) => setUnderbase(e.target.checked)} />
              Podtlač bielou (tmavý textil)
            </label>
          </div>
          <button className="ss-btn" onClick={run} disabled={busy}>{busy ? 'Pracujem…' : 'Urobiť separácie'}</button>
          {error && <p className="ss-error">{error}</p>}
        </div>
      )}

      {preview && (
        <div className="ss-card">
          <strong>Náhľad po separácii</strong>
          <img className="ss-preview" src={preview} alt="Náhľad" />
          {mode === 'auto' && inks.length > 0 && (
            <div className="ss-stack">
              <small className="ss-muted">{nb('Farby môžeš pomenovať (napr. Pantone kód) a spustiť znova.')}</small>
              {inks.map((k, i) => (
                <label key={i} className="ss-inkname">
                  <span className="ss-chip sm" style={{ background: k.hex }} />
                  <input value={k.name} onChange={(e) => setInks(inks.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {films.length > 0 && (
        <div className="ss-card">
          <div className="ss-row"><strong className="ss-grow">Filmy ({films.length})</strong><button className="ss-btn sm" onClick={downloadAll}>Stiahnuť všetky</button></div>
          <ul className="ss-films">
            {films.map((f, n) => (
              <li key={n}>
                <img src={f.url} alt={f.ink.name} />
                <div className="ss-row">
                  <span className="ss-chip sm" style={{ background: f.ink.hex }} />
                  <span className="ss-grow">{f.ink.name}<small className="ss-muted"> · {Math.round(f.coverage * 100)}&nbsp;%</small></span>
                  <button className="ss-btn sm ghost" onClick={() => download(f.blob, `${slug(fileName)}-${n + 1}-${slug(f.ink.name)}.png`)}>Stiahnuť</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

const STANDARDS: { title: string; items: string[] }[] = [
  {
    title: 'Sieťotlač (textil, plagáty)',
    items: [
      'Každá farba má vlastný film, 100 % čierna na bielom (pozitív).',
      'Registračné krížiky na každom filme na rovnakom mieste.',
      'Najtenšia čiara aspoň 0,3 až 0,5 mm, najmenší text cca 6 až 8 bodov.',
      'Presah farieb (trapping) 0,1 až 0,3 mm, aby nevznikli biele medzery.',
      'Raster pre fotky a prechody 35 až 55 lpi, uhol 22,5°.',
      'Sieťovina: hrubý textil 43 až 77 nití/cm, jemné detaily 90 až 120 nití/cm.',
      'Tmavý textil: najprv podtlač bielou, farby nad ňou.',
      'Farby pomenované presne podľa Pantone (napr. PANTONE 7621 C).',
    ],
  },
  {
    title: 'Ofset a digitálna tlač (EÚ, ISO 12647-2)',
    items: [
      'Farebný profil: natieraný papier PSO Coated v3 (FOGRA51), nenatieraný PSO Uncoated v3 (FOGRA52). Staršie tlačiarne ešte ISO Coated v2 (FOGRA39).',
      'Celkové krytie farieb (TAC): natieraný do 300 %, nenatieraný do 260 až 280 %, noviny do 240 %.',
      'Rozlíšenie 300 ppi pri 100 % veľkosti, veľkoformát (bannery) 100 až 150 ppi.',
      'Spadávka 3 mm (bannery 5 až 10 mm), dôležité veci aspoň 3 až 5 mm od orezu.',
      'Export do PDF/X-4 (alebo PDF/X-1a, ak to tlačiareň chce), písma vložené alebo v krivkách.',
      'Čierny text 100 K s preťahom (overprint), veľké čierne plochy sýta čierna napr. C60 M40 Y40 K100.',
      'Biela nikdy s preťahom. Priame farby nastavené ako spot, nie CMYK.',
      'Orezové značky a popis súboru (názov, verzia, profil).',
    ],
  },
  {
    title: 'DTF, sublimácia a potlač textilu digitálne',
    items: [
      'PNG s priehľadným pozadím, 300 dpi v skutočnej veľkosti.',
      'Žiadne polopriehľadné okraje, ak tlačiareň nepovie inak.',
      'Farby v RGB (sRGB), tlačiareň si ich prevedie sama.',
    ],
  },
]

export function Tlac() {
  return (
    <div className="ss-stack">
      <details className="ss-sub">
        <summary>Separácie farieb na sieťotlač</summary>
        <div className="ss-sub-body"><Separations /></div>
      </details>
      <details className="ss-sub">
        <summary>Kontrolný zoznam: štandardy tlače v EÚ</summary>
        <div className="ss-sub-body ss-stack">
          {STANDARDS.map((s) => (
            <div key={s.title} className="ss-card">
              <strong>{s.title}</strong>
              <ul className="ss-checklist">
                {s.items.map((it) => <li key={it}><label><input type="checkbox" /> {nb(it)}</label></li>)}
              </ul>
            </div>
          ))}
        </div>
      </details>
    </div>
  )
}
