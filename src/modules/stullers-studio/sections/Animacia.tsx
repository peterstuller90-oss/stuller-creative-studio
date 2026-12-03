import { useEffect, useRef, useState } from 'react'
import { readPsdFile, readSvg, type LayerDoc } from '../lib/layers'
import { FORMATS, canvasBlob, download, ease, nb, slug } from '../lib/util'
import { clamp, onJob, type AnimJob } from '../lib/jobs'
import { PSD, SVG } from '../lib/podklady'
import { Zdroj } from './Zdroj'
import { FormatPicker } from './FormatPicker'

/** Animation from a vector (SVG) or a Photoshop file (PSD): each layer gets its own entrance. */

const PRESETS: { id: string; name: string }[] = [
  { id: 'none', name: 'Bez pohybu' },
  { id: 'fade', name: 'Prelínanie' },
  { id: 'up', name: 'Zdola' },
  { id: 'down', name: 'Zhora' },
  { id: 'left', name: 'Zľava' },
  { id: 'right', name: 'Sprava' },
  { id: 'zoom', name: 'Zväčšenie' },
  { id: 'pulse', name: 'Pulzovanie' },
]

interface Settings { format: string; seconds: number; inSec: number; stagger: number; bg: string; fit: 'contain' | 'cover' }

const FPS = 30
/** Slovak decimal comma: 0.8 -> "0,8". */
const dec = (v: number) => String(v).replace('.', ',')

function drawFrame(ctx: CanvasRenderingContext2D, W: number, H: number, doc: LayerDoc, s: Settings, t: number) {
  ctx.globalAlpha = 1
  ctx.fillStyle = s.bg
  ctx.fillRect(0, 0, W, H)
  const k = s.fit === 'cover' ? Math.max(W / doc.width, H / doc.height) : Math.min(W / doc.width, H / doc.height)
  const dw = doc.width * k, dh = doc.height * k
  const x0 = (W - dw) / 2, y0 = (H - dh) / 2
  const shift = Math.min(W, H) * 0.12
  let n = 0
  for (const l of doc.layers) {
    if (!l.on) continue
    const p = l.preset === 'none' ? 1 : ease((t - n * s.stagger) / s.inSec)
    n++
    let dx = 0, dy = 0, sc = 1, a = 1
    switch (l.preset) {
      case 'fade': a = p; break
      case 'up': dy = shift * (1 - p); a = p; break
      case 'down': dy = -shift * (1 - p); a = p; break
      case 'left': dx = -shift * (1 - p); a = p; break
      case 'right': dx = shift * (1 - p); a = p; break
      case 'zoom': sc = 0.6 + 0.4 * p; a = p; break
      case 'pulse': sc = 1 + 0.04 * Math.sin(t * Math.PI * 2 * 0.8) * p; a = p; break
    }
    if (a <= 0) continue
    ctx.save()
    ctx.globalAlpha = a
    ctx.translate(W / 2 + dx, H / 2 + dy)
    ctx.scale(sc, sc)
    ctx.translate(-W / 2, -H / 2)
    ctx.drawImage(l.image, x0, y0, dw, dh)
    ctx.restore()
  }
}

const pickMime = () =>
  ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ?? ''

export function Animacia({ source }: { source: 'svg' | 'psd' }) {
  const [doc, setDoc] = useState<LayerDoc | null>(null)
  const [fileName, setFileName] = useState('')
  const [s, setS] = useState<Settings>({ format: 'ig', seconds: 4, inSec: 0.8, stagger: 0.25, bg: '#ffffff', fit: 'contain' })
  const [playing, setPlaying] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const fmt = FORMATS.find((f) => f.id === s.format) ?? FORMATS[0]

  // Preview at a small size (same proportions), looping.
  useEffect(() => {
    const c = canvas.current
    if (!c || !doc) return
    const k = 640 / Math.max(fmt.w, fmt.h)
    c.width = Math.round(fmt.w * k); c.height = Math.round(fmt.h * k)
    const ctx = c.getContext('2d')!
    let raf = 0
    const t0 = performance.now()
    const loop = (now: number) => {
      const t = playing ? ((now - t0) / 1000) % s.seconds : s.seconds
      drawFrame(ctx, c.width, c.height, doc, s, t)
      if (playing) raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [doc, s, fmt, playing])

  const open = async (f: File | undefined) => {
    if (!f) return
    setError(''); setBusy('Načítavam vrstvy…')
    try {
      setDoc(source === 'svg' ? await readSvg(f) : await readPsdFile(f))
      setFileName(f.name.replace(/\.[^.]+$/, ''))
    } catch (e) { setError((e as Error).message) }
    setBusy('')
  }

  // A job from the assistant: load its file, then apply its settings (and one motion for every layer).
  useEffect(() => onJob<AnimJob>(source === 'svg' ? 'animacia-svg' : 'animacia-psd', async (job) => {
    setError(''); setBusy('Načítavam vrstvy…')
    try {
      const d = source === 'svg' ? await readSvg(job.file) : await readPsdFile(job.file)
      const preset = PRESETS.some((p) => p.id === job.preset) ? job.preset! : ''
      setDoc(preset ? { ...d, layers: d.layers.map((l) => ({ ...l, preset })) } : d)
      setFileName(job.file.name.replace(/\.[^.]+$/, ''))
      setS((cur) => ({
        format: FORMATS.some((f) => f.id === job.format) ? job.format! : cur.format,
        seconds: clamp(job.seconds, 2, 15, cur.seconds),
        inSec: clamp(job.inSec, 0.2, 3, cur.inSec),
        stagger: clamp(job.stagger, 0, 1.5, cur.stagger),
        bg: /^#[0-9a-f]{6}$/i.test(job.bg ?? '') ? job.bg! : cur.bg,
        fit: job.fit === 'cover' || job.fit === 'contain' ? job.fit : cur.fit,
      }))
      setPlaying(true)
    } catch (e) { setError((e as Error).message) }
    setBusy('')
  }), [source])

  const setLayer = (i: number, patch: Partial<LayerDoc['layers'][number]>) =>
    doc && setDoc({ ...doc, layers: doc.layers.map((l, j) => (j === i ? { ...l, ...patch } : l)) })

  const exportVideo = async () => {
    if (!doc) return
    const mime = pickMime()
    if (!mime) { setError('Tento prehliadač nevie nahrávať video. Skús Safari alebo Chrome.'); return }
    setError(''); setBusy('Nahrávam video… (trvá toľko, koľko animácia)')
    const c = document.createElement('canvas')
    c.width = fmt.w; c.height = fmt.h
    const ctx = c.getContext('2d')!
    drawFrame(ctx, fmt.w, fmt.h, doc, s, 0)
    const stream = c.captureStream(FPS)
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: fmt.w > 2000 ? 40_000_000 : 16_000_000 })
    const chunks: Blob[] = []
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    const done = new Promise<void>((r) => { rec.onstop = () => r() })
    rec.start()
    const t0 = performance.now()
    await new Promise<void>((resolve) => {
      const step = (now: number) => {
        const t = (now - t0) / 1000
        drawFrame(ctx, fmt.w, fmt.h, doc, s, Math.min(t, s.seconds))
        if (t < s.seconds + 0.2) requestAnimationFrame(step)
        else resolve()
      }
      requestAnimationFrame(step)
    })
    rec.stop()
    await done
    const ext = mime.includes('mp4') ? 'mp4' : 'webm'
    download(new Blob(chunks, { type: mime.split(';')[0] }), `${slug(fileName)}-${fmt.id}-${fmt.w}x${fmt.h}.${ext}`)
    setBusy('')
  }

  const exportStill = async () => {
    if (!doc) return
    const c = document.createElement('canvas')
    c.width = fmt.w; c.height = fmt.h
    drawFrame(c.getContext('2d')!, fmt.w, fmt.h, doc, s, s.seconds)
    download(await canvasBlob(c), `${slug(fileName)}-${fmt.id}-${fmt.w}x${fmt.h}.png`)
  }

  const order = doc ? doc.layers.map((l, i) => ({ l, i })).reverse() : []

  return (
    <div className="ss-stack">
      <p className="ss-muted">{source === 'svg'
        ? nb('Nahraj SVG z Illustratora (Súbor › Exportovať › SVG). Každá vrstva alebo skupina sa hýbe zvlášť.')
        : nb('Nahraj PSD. Každá vrstva alebo skupina na najvyššej úrovni sa hýbe zvlášť. Režimy prelínania vrstiev sa zatiaľ neprenášajú.')}</p>
      <Zdroj filter={source === 'svg' ? SVG : PSD} accept={source === 'svg' ? '.svg,image/svg+xml' : '.psd,image/vnd.adobe.photoshop'} onFile={(f) => void open(f)} title={source === 'svg' ? 'SVG z podkladov' : 'PSD z podkladov'}>
        <label className="ss-drop">
          <input type="file" accept={source === 'svg' ? '.svg,image/svg+xml' : '.psd,image/vnd.adobe.photoshop'} onChange={(e) => open(e.target.files?.[0])} />
          <span>{doc ? `${fileName} · ${doc.layers.length} vrstiev · vybrať iný súbor` : source === 'svg' ? 'Vybrať SVG' : 'Vybrať PSD'}</span>
        </label>
      </Zdroj>
      {error && <p className="ss-error">{error}</p>}

      {doc && (
        <>
          <FormatPicker value={s.format} onChange={(format) => setS({ ...s, format })} />
          <div className="ss-preview-wrap">
            <canvas ref={canvas} className="ss-canvas" onClick={() => setPlaying((p) => !p)} />
            <small className="ss-muted">{playing ? 'Ťukni na náhľad pre zastavenie' : 'Ťukni pre prehranie'}</small>
          </div>

          <div className="ss-card">
            <div className="ss-grid2">
              <label className="ss-field"><span>Dĺžka: {dec(s.seconds)}&nbsp;s</span>
                <input type="range" min={2} max={15} step={0.5} value={s.seconds} onChange={(e) => setS({ ...s, seconds: +e.target.value })} /></label>
              <label className="ss-field"><span>Nábeh vrstvy: {dec(s.inSec)}&nbsp;s</span>
                <input type="range" min={0.2} max={3} step={0.1} value={s.inSec} onChange={(e) => setS({ ...s, inSec: +e.target.value })} /></label>
              <label className="ss-field"><span>Odstup medzi vrstvami: {dec(s.stagger)}&nbsp;s</span>
                <input type="range" min={0} max={1.5} step={0.05} value={s.stagger} onChange={(e) => setS({ ...s, stagger: +e.target.value })} /></label>
              <label className="ss-field"><span>Pozadie</span>
                <input type="color" value={s.bg} onChange={(e) => setS({ ...s, bg: e.target.value })} /></label>
            </div>
            <div className="ss-seg">
              <button className={s.fit === 'contain' ? 'on' : ''} onClick={() => setS({ ...s, fit: 'contain' })}>Zmestiť celé</button>
              <button className={s.fit === 'cover' ? 'on' : ''} onClick={() => setS({ ...s, fit: 'cover' })}>Vyplniť formát</button>
            </div>
          </div>

          <details className="ss-sub">
            <summary>Vrstvy ({doc.layers.length})</summary>
            <ul className="ss-layers ss-sub-body">
              {order.map(({ l, i }) => (
                <li key={i}>
                  <label className="ss-check"><input type="checkbox" checked={l.on} onChange={(e) => setLayer(i, { on: e.target.checked })} />{l.name}</label>
                  <select value={l.preset} onChange={(e) => setLayer(i, { preset: e.target.value })}>
                    {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </li>
              ))}
            </ul>
          </details>

          <div className="ss-row">
            <button className="ss-btn" onClick={exportVideo} disabled={!!busy}>Stiahnuť video</button>
            <button className="ss-btn ghost" onClick={exportStill} disabled={!!busy}>Posledný snímok (PNG)</button>
          </div>
        </>
      )}
      {busy && <p className="ss-muted">{busy}</p>}
    </div>
  )
}
