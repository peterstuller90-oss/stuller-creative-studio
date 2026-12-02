import { useState } from 'react'
import { usePalette } from '../lib/palette'
import { nb } from '../lib/util'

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
      <div className="ss-info">
        <strong>Vzorkovník, s ktorým pracujeme</strong>
        <p>{nb('PANTONE Formula Guide Solid Coated & Uncoated (GP1601C), aktuálne vydanie. Má 2 390 priamych farieb, z toho 224 nových (kódy 6225 až 6448). Kód s koncovkou C je pre natieraný papier, U pre nenatieraný.')}</p>
        <p className="ss-muted">{nb('Farby na obrazovke sú len orientačné. Pri tlači vždy platí tlačený vzorkovník. Pantone farebné hodnoty sú licencované, preto si sem kód a farbu zapíšeš sám (z vejára alebo z Pantone Connect).')}</p>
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
