import { useState, type ReactNode } from 'react'
import { addPodklad, local, type Subor } from '../lib/projekty'
import { usePodklady, type Filter } from '../lib/podklady'
import { Icon } from './Icon'

/**
 * Odkiaľ nástroj berie súbor.
 * V projekte: z podkladov projektu (ťukneš na náhľad). Nový súbor sa pridá rovno medzi podklady.
 * Mimo projektu (rýchly režim): pôvodné nahratie súboru (children).
 */

export function Zdroj({ filter, accept, onFile, title, children }: { filter: Filter; accept: string; onFile: (f: File) => void; title?: string; children: ReactNode }) {
  const { projekt, list, here } = usePodklady()
  const [sel, setSel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!projekt || !list) return <>{children}</>

  const items = list.filter(filter)

  async function pick(s: Subor) {
    setError('')
    const f = await local.get(s.id)
    if (!f) { setError(`${s.nazov} je uložený v inom zariadení. Pridaj ho sem znova.`); return }
    setSel(s.id)
    onFile(f)
  }

  async function add(f: File | undefined) {
    if (!f) return
    setError(''); setBusy(true)
    try {
      const row = await addPodklad(projekt!.id, f)
      setSel(row.id)
      onFile(f)
    } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }

  return (
    <div className="ss-stack tight">
      {title && <strong className="ss-zdroj-title">{title}</strong>}
      <div className="ss-zdroj">
        {items.map((s) => (
          <button key={s.id} className={`ss-zdroj-item${sel === s.id ? ' on' : ''}${here.has(s.id) ? '' : ' away'}`} onClick={() => void pick(s)} title={s.nazov}>
            {s.nahlad ? <img src={s.nahlad} alt="" /> : <span className="ss-zdroj-icon"><Icon name="ponuky" size={26} /></span>}
            <small>{s.nazov}</small>
          </button>
        ))}
        <label className="ss-zdroj-item add">
          <input type="file" accept={accept} hidden onChange={(e) => { void add(e.target.files?.[0]); e.target.value = '' }} />
          <span className="ss-zdroj-icon"><Icon name={busy ? 'analyza' : 'plus'} size={24} className={busy ? 'ss-spin' : ''} /></span>
          <small>{busy ? 'Pridávam…' : 'Nový podklad'}</small>
        </label>
      </div>
      {!items.length && <small className="ss-muted">V podkladoch projektu tu zatiaľ nič nie je. Pridaj súbor, uloží sa aj do podkladov.</small>}
      {error && <small className="ss-error">{error}</small>}
    </div>
  )
}
