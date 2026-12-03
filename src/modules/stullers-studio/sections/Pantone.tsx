import { useEffect, useMemo, useState } from 'react'
import { najblizsie, zhoda, type Farba } from '../lib/farby'
import { importKniznica, KNIZNICA_EVENT, loadKniznica, saveKniznica } from '../lib/kniznica'
import { usePalette } from '../lib/palette'
import { addFarba, getAktivny, listProjekty, type Projekt } from '../lib/projekty'
import { nb } from '../lib/util'
import { Icon } from './Icon'
import { usePodklady } from '../lib/podklady'

/** Vyberieš farbu a appka ukáže najbližšie Pantone farby (Delta E 2000) z našich farieb a nahraného zoznamu. */
function Hladanie({ nase, onSave }: { nase: Farba[]; onSave: (f: Farba) => void }) {
  const [hex, setHex] = useState('#c8102e')
  const [text, setText] = useState('#c8102e')
  const [kniznica, setKniznica] = useState<Farba[]>(loadKniznica)
  const [msg, setMsg] = useState('')
  const [projekty, setProjekty] = useState<Projekt[] | null>(null)
  const [ciel, setCiel] = useState('')
  const aktivny = getAktivny()
  const { list: podklady } = usePodklady()
  const zPodkladov = useMemo(() => [...new Set((podklady ?? []).flatMap((s) => s.tech.farby ?? []).map((c) => c.toLowerCase()))].slice(0, 24), [podklady])

  useEffect(() => {
    const on = () => setKniznica(loadKniznica())
    window.addEventListener(KNIZNICA_EVENT, on)
    return () => window.removeEventListener(KNIZNICA_EVENT, on)
  }, [])
  useEffect(() => { if (!aktivny && projekty === null) listProjekty().then((l) => setProjekty(l.filter((p) => !p.archiv))).catch(() => setProjekty([])) }, [aktivny, projekty])

  const zdroj = useMemo(() => {
    const m = new Map<string, Farba>()
    for (const f of kniznica) m.set(f.code, f)
    for (const f of nase) m.set(f.code, { ...f, zdroj: 'naše' })
    return [...m.values()]
  }, [kniznica, nase])
  const vysledky = useMemo(() => (zdroj.length ? najblizsie(hex, zdroj, 8) : []), [hex, zdroj])

  const pick = (h: string) => { setHex(h); setText(h) }
  const typed = (t: string) => { setText(t); const m = /^#?([0-9a-f]{6})$/i.exec(t.trim()); if (m) setHex('#' + m[1].toLowerCase()) }

  async function doProjektu(f: Farba) {
    const id = aktivny?.id ?? ciel
    if (!id) { setMsg('Vyber projekt, kam farbu pridať.'); return }
    try {
      await addFarba(id, { code: f.code, hex: f.hex })
      setMsg(`${f.code} je v projekte ${aktivny?.nazov ?? projekty?.find((p) => p.id === id)?.nazov ?? ''}.`)
    } catch (e) { setMsg((e as Error).message) }
  }

  async function nahraj(file: File | undefined) {
    if (!file) return
    try { setMsg(`Nahraných ${await importKniznica(file)} farieb.`) } catch (e) { setMsg((e as Error).message) }
  }

  return (
    <div className="ss-card">
      <strong className="ss-row tight"><Icon name="pantone" size={20} />Nájdi najbližšiu Pantone</strong>
      <div className="ss-row">
        <input type="color" className="ss-picker" value={hex} onChange={(e) => pick(e.target.value)} aria-label="Vyber farbu" />
        <label className="ss-field ss-grow"><span>Farba (hex)</span>
          <input value={text} onChange={(e) => typed(e.target.value)} placeholder="#c8102e" maxLength={7} />
        </label>
      </div>
      {zPodkladov.length > 0 && (
        <div className="ss-stack tight">
          <small className="ss-muted">Farby z podkladov projektu, ťukni a nájdem Pantone:</small>
          <div className="ss-row tight">{zPodkladov.map((c) => <button key={c} className={`ss-chip tap${c === hex ? ' on' : ''}`} style={{ background: c }} title={c} aria-label={c} onClick={() => pick(c)} />)}</div>
        </div>
      )}
      {!aktivny && projekty && projekty.length > 0 && (
        <label className="ss-field"><span>Pridávať do projektu</span>
          <select className="ss-select" value={ciel} onChange={(e) => setCiel(e.target.value)}>
            <option value="">vyber projekt…</option>
            {projekty.map((p) => <option key={p.id} value={p.id}>{p.nazov}</option>)}
          </select>
        </label>
      )}
      {!zdroj.length && <p className="ss-muted">{nb('Zatiaľ nemám v čom hľadať. Ulož si naše farby nižšie alebo nahraj zoznam Pantone farieb.')}</p>}
      <ul className="ss-matches">
        {vysledky.map((f) => (
          <li key={f.code}>
            <span className="ss-pair"><span style={{ background: hex }} /><span style={{ background: f.hex }} /></span>
            <div className="ss-grow">
              <strong>{f.code}</strong>
              <small className="ss-muted">{f.hex} · ΔE {f.dE.toFixed(1).replace('.', ',')} · {zhoda(f.dE)}{f.zdroj === 'naše' ? ' · naša' : ''}</small>
            </div>
            <button className="ss-btn sm" onClick={() => void doProjektu(f)}>Do projektu</button>
            {f.zdroj !== 'naše' && <button className="ss-btn sm ghost" onClick={() => onSave(f)} aria-label="Uložiť medzi naše" title="Uložiť medzi naše farby"><Icon name="plus" size={16} /></button>}
          </li>
        ))}
      </ul>
      {msg && <small className="ss-muted">{msg}</small>}
      <div className="ss-row tight">
        <label className="ss-btn sm ghost">
          <Icon name="podklady" size={16} />Nahrať zoznam (ASE, CSV)
          <input type="file" accept=".ase,.csv,.txt" hidden onChange={(e) => { void nahraj(e.target.files?.[0]); e.target.value = '' }} />
        </label>
        {kniznica.length > 0 && <small className="ss-muted">V zozname: {kniznica.length} farieb · <button className="ss-link inline" onClick={() => { if (confirm('Vymazať nahraný zoznam?')) saveKniznica([]) }}>vymazať</button></small>}
      </div>
      <small className="ss-muted">{nb('Farby na obrazovke sú orientačné, pri tlači platí tlačený vejár. ΔE pod 2 je oku takmer rovnaká farba.')}</small>
    </div>
  )
}

/**
 * Pantone colors we work with. The app does not ship Pantone's own color data (it is licensed);
 * Peter types the code from the printed guide and picks the screen color, and the list is reused
 * in the separations.
 */
export function Pantone() {
  const [spots, setSpots] = usePalette()
  const [code, setCode] = useState('')
  const [hex, setHex] = useState('#5b4b7a')
  const [note, setNote] = useState('')

  const add = () => {
    const c = code.trim()
    if (!c) return
    const full = /^pantone/i.test(c) ? c.replace(/^pantone/i, 'PANTONE') : `PANTONE ${c}`
    setSpots([...spots, { id: Date.now().toString(36), code: full, hex, note: note.trim() || undefined }])
    setCode('')
    setNote('')
  }

  return (
    <div className="ss-stack">
      <Hladanie nase={spots} onSave={(f) => { if (!spots.some((x) => x.code === f.code)) setSpots([...spots, { id: Date.now().toString(36), code: f.code, hex: f.hex }]) }} />
      <div className="ss-info">
        <strong>Vzorkovník, s ktorým pracujeme</strong>
        <p>{nb('PANTONE Formula Guide Solid Coated & Uncoated (GP1601C), aktuálne vydanie. Má 2 390 priamych farieb, z toho 224 nových (kódy 6225 až 6448). Kód s koncovkou C je pre natieraný papier, U pre nenatieraný.')}</p>
        <p className="ss-muted">{nb('Farby na obrazovke sú len orientačné. Pri tlači vždy platí tlačený vzorkovník. Pantone farebné hodnoty sú licencované: kód a farbu si zapíšeš sám, alebo nahráš export knižnice z Pantone Connect (ASE).')}</p>
      </div>

      <div className="ss-card">
        <div className="ss-grid3">
          <label className="ss-field">
            <span>Kód</span>
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="napr. 7621 C" onKeyDown={(e) => e.key === 'Enter' && add()} />
          </label>
          <label className="ss-field">
            <span>Farba na obrazovke</span>
            <input type="color" value={hex} onChange={(e) => setHex(e.target.value)} />
          </label>
          <label className="ss-field">
            <span>Poznámka</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="napr. Divo červená" />
          </label>
        </div>
        <button className="ss-btn" onClick={add} disabled={!code.trim()}>Pridať farbu</button>
      </div>

      {spots.length > 0 ? (
        <ul className="ss-swatches">
          {spots.map((s) => (
            <li key={s.id}>
              <span className="ss-chip" style={{ background: s.hex }} />
              <div className="ss-grow">
                <strong>{s.code}</strong>
                <small className="ss-muted">{s.hex}{s.note ? ` · ${s.note}` : ''}</small>
              </div>
              <button className="ss-btn sm ghost" onClick={() => setSpots(spots.filter((x) => x.id !== s.id))}>Odstrániť</button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ss-muted">Zatiaľ žiadne farby. Pridaj prvú hore.</p>
      )}
    </div>
  )
}
