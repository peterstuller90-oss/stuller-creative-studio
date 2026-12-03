import { useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { createProjekt, listProjekty, type Projekt } from '../lib/projekty'
import { nb, skDate } from '../lib/util'
import { Icon } from './Icon'

/** Zoznam projektov (hlavné menu) a založenie nového. */

const open = (id: string) => { location.hash = `#/stullers-studio/p/${id}` }

export function Projekty() {
  const [list, setList] = useState<Projekt[] | null>(null)
  const [thumbs, setThumbs] = useState<Record<string, string[]>>({})
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const [nazov, setNazov] = useState('')
  const [klient, setKlient] = useState('')
  const [busy, setBusy] = useState(false)
  const [archiv, setArchiv] = useState(false)

  useEffect(() => {
    listProjekty().then(setList).catch((e: Error) => { setList([]); setError(e.message) })
    // Pár náhľadov podkladov ku každému projektu.
    supabase.from('studio_subory').select('projekt_id, nahlad').eq('druh', 'podklad').not('nahlad', 'is', null)
      .order('created_at', { ascending: true }).limit(200)
      .then(({ data }) => {
        const t: Record<string, string[]> = {}
        for (const r of (data ?? []) as { projekt_id: string; nahlad: string }[]) {
          t[r.projekt_id] ??= []
          if (t[r.projekt_id].length < 4) t[r.projekt_id].push(r.nahlad)
        }
        setThumbs(t)
      })
  }, [])

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!nazov.trim() || busy) return
    setBusy(true); setError('')
    try {
      const p = await createProjekt(nazov, klient)
      open(p.id)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const shown = (list ?? []).filter((p) => p.archiv === archiv)

  return (
    <section className="ss-stack">
      <div className="ss-row">
        <h2 className="ss-h2 ss-grow">Projekty</h2>
        {!adding && <button className="ss-btn" onClick={() => setAdding(true)}><Icon name="plus" size={20} />Nový projekt</button>}
      </div>

      {adding && (
        <form className="ss-card" onSubmit={add}>
          <label className="ss-field"><span>Názov projektu</span>
            <input value={nazov} onChange={(e) => setNazov(e.target.value)} placeholder="napríklad Divotraily logo" autoFocus maxLength={120} />
          </label>
          <label className="ss-field"><span>Klient (nepovinné)</span>
            <input value={klient} onChange={(e) => setKlient(e.target.value)} placeholder="napríklad Divotraily" maxLength={120} />
          </label>
          <div className="ss-row">
            <button className="ss-btn" disabled={!nazov.trim() || busy}>{busy ? 'Zakladám…' : 'Založiť a otvoriť'}</button>
            <button type="button" className="ss-btn ghost" onClick={() => setAdding(false)}>Zrušiť</button>
          </div>
        </form>
      )}

      {error && <p className="ss-error">{error}</p>}
      {list === null && <p className="ss-muted">Načítavam…</p>}
      {list && !shown.length && !adding && (
        <p className="ss-muted">{nb(archiv ? 'V archíve nič nie je.' : 'Zatiaľ žiadny projekt. Založ prvý a nahádž doň podklady.')}</p>
      )}

      <ul className="ss-projects">
        {shown.map((p) => (
          <li key={p.id}>
            <button className="ss-project" onClick={() => open(p.id)}>
              <div className="ss-project-thumbs">
                {(thumbs[p.id] ?? []).map((t, i) => <img key={i} src={t} alt="" />)}
                {!(thumbs[p.id] ?? []).length && <Icon name="projekt" size={30} />}
              </div>
              <div className="ss-grow">
                <strong>{p.nazov}</strong>
                <small>{[p.klient, `upravené ${skDate(new Date(p.updated_at))}`].filter(Boolean).join(' · ')}</small>
                {p.analyza && <small className="ss-tag">analýza ✓</small>}
              </div>
              <Icon name="dalej" className="ss-arrow" />
            </button>
          </li>
        ))}
      </ul>
      {list && list.some((p) => p.archiv) && (
        <button className="ss-link" onClick={() => setArchiv(!archiv)}>{archiv ? <><Icon name="spat" size={18} />Späť na projekty</> : <><Icon name="archiv" size={18} />Archív</>}</button>
      )}
    </section>
  )
}
