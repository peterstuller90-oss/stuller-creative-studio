import { useEffect, useRef, useState } from 'react'
import { FORMATS, canvasBlob, download, loadImage, nb, slug } from '../lib/util'
import { FormatPicker } from './FormatPicker'
import { clamp, onJob, type MockupJob } from '../lib/jobs'
import { getAktivny } from '../lib/projekty'
import { OBRAZOK } from '../lib/podklady'
import { Zdroj } from './Zdroj'

/** Mockups: a photo (shirt, poster, wall…) with the design placed on it, exported in the three formats. */

interface Place { x: number; y: number; size: number; rot: number; blend: boolean; opacity: number }

function draw(ctx: CanvasRenderingContext2D, W: number, H: number, bg: HTMLImageElement | null, art: HTMLImageElement | null, p: Place) {
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = '#f2f2f2'
  ctx.fillRect(0, 0, W, H)
  if (bg) {
    const k = Math.max(W / bg.naturalWidth, H / bg.naturalHeight)
    ctx.drawImage(bg, (W - bg.naturalWidth * k) / 2, (H - bg.naturalHeight * k) / 2, bg.naturalWidth * k, bg.naturalHeight * k)
  }
  if (art) {
    const w = (W * p.size) / 100
    const h = (w * art.naturalHeight) / art.naturalWidth
    ctx.save()
    ctx.translate((W * p.x) / 100, (H * p.y) / 100)
    ctx.rotate((p.rot * Math.PI) / 180)
    ctx.globalAlpha = p.opacity / 100
    // Multiply lets the folds and texture of the photo show through the design.
    if (p.blend) ctx.globalCompositeOperation = 'multiply'
    ctx.drawImage(art, -w / 2, -h / 2, w, h)
    ctx.restore()
  }
}

export function Mockupy() {
  const inProject = !!getAktivny()
  const [format, setFormat] = useState('ig')
  const [bg, setBg] = useState<HTMLImageElement | null>(null)
  const [art, setArt] = useState<HTMLImageElement | null>(null)
  const [artName, setArtName] = useState('mockup')
  const [p, setP] = useState<Place>({ x: 50, y: 50, size: 40, rot: 0, blend: true, opacity: 100 })
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
  const fmt = FORMATS.find((f) => f.id === format) ?? FORMATS[0]

  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const k = 640 / Math.max(fmt.w, fmt.h)
    c.width = Math.round(fmt.w * k); c.height = Math.round(fmt.h * k)
    draw(c.getContext('2d')!, c.width, c.height, bg, art, p)
  }, [bg, art, p, fmt])

  const pick = async (f: File | undefined, set: (i: HTMLImageElement) => void) => {
    if (f) set(await loadImage(URL.createObjectURL(f)))
  }

  // A job from the assistant: photo, design and placement.
  useEffect(() => onJob<MockupJob>('mockupy', async (job) => {
    if (FORMATS.some((f) => f.id === job.format)) setFormat(job.format!)
    if (job.photo) setBg(await loadImage(URL.createObjectURL(job.photo)))
    if (job.art) { setArt(await loadImage(URL.createObjectURL(job.art))); setArtName(job.art.name.replace(/\.[^.]+$/, '')) }
    setP((cur) => ({
      x: clamp(job.x, 0, 100, cur.x), y: clamp(job.y, 0, 100, cur.y), size: clamp(job.size, 5, 150, cur.size),
      rot: clamp(job.rot, -180, 180, cur.rot), opacity: clamp(job.opacity, 10, 100, cur.opacity),
      blend: typeof job.blend === 'boolean' ? job.blend : cur.blend,
    }))
  }), [])

  // Move the design by dragging it on the preview.
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, px: p.x, py: p.y }
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current
    if (!d) return
    const r = e.currentTarget.getBoundingClientRect()
    setP({ ...p, x: d.px + ((e.clientX - d.x) / r.width) * 100, y: d.py + ((e.clientY - d.y) / r.height) * 100 })
  }

  const exportPng = async () => {
    const c = document.createElement('canvas')
    c.width = fmt.w; c.height = fmt.h
    draw(c.getContext('2d')!, fmt.w, fmt.h, bg, art, p)
    download(await canvasBlob(c), `${slug(artName)}-mockup-${fmt.id}-${fmt.w}x${fmt.h}.png`)
  }

  return (
    <div className="ss-stack">
      <p className="ss-muted">{nb(inProject ? 'Vyber z podkladov fotku (tričko, plagát, stena…) a návrh. Návrh posúvaš ťahaním v náhľade.' : 'Nahraj fotku (tričko, plagát, stena…) a svoj návrh (najlepšie PNG s priehľadným pozadím). Návrh posúvaš ťahaním v náhľade.')}</p>
      <div className={inProject ? 'ss-stack' : 'ss-grid2'}>
        <Zdroj filter={OBRAZOK} accept="image/*" onFile={(f) => void pick(f, setBg)} title="Fotka (tričko, plagát…)">
          <label className="ss-drop sm">
            <input type="file" accept="image/*" onChange={(e) => pick(e.target.files?.[0], setBg)} />
            <span>{bg ? 'Fotka ✓ (zmeniť)' : 'Vybrať fotku'}</span>
          </label>
        </Zdroj>
        <Zdroj filter={OBRAZOK} accept="image/*" onFile={(f) => { setArtName(f.name.replace(/\.[^.]+$/, '')); void pick(f, setArt) }} title="Návrh">
          <label className="ss-drop sm">
            <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) setArtName(f.name.replace(/\.[^.]+$/, '')); pick(f, setArt) }} />
            <span>{art ? 'Návrh ✓ (zmeniť)' : 'Vybrať návrh'}</span>
          </label>
        </Zdroj>
      </div>
      <FormatPicker value={format} onChange={setFormat} />
      <div className="ss-preview-wrap">
        <canvas ref={canvas} className="ss-canvas grab" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => { drag.current = null }} />
      </div>
      <div className="ss-card">
        <div className="ss-grid2">
          <label className="ss-field"><span>Veľkosť návrhu: {Math.round(p.size)}&nbsp;%</span>
            <input type="range" min={5} max={120} value={p.size} onChange={(e) => setP({ ...p, size: +e.target.value })} /></label>
          <label className="ss-field"><span>Otočenie: {p.rot}°</span>
            <input type="range" min={-45} max={45} value={p.rot} onChange={(e) => setP({ ...p, rot: +e.target.value })} /></label>
          <label className="ss-field"><span>Krytie: {p.opacity}&nbsp;%</span>
            <input type="range" min={20} max={100} value={p.opacity} onChange={(e) => setP({ ...p, opacity: +e.target.value })} /></label>
          <label className="ss-check"><input type="checkbox" checked={p.blend} onChange={(e) => setP({ ...p, blend: e.target.checked })} />Prenásobiť (vidno textúru fotky)</label>
        </div>
      </div>
      <button className="ss-btn" onClick={exportPng} disabled={!art && !bg}>Stiahnuť mockup (PNG)</button>
    </div>
  )
}
