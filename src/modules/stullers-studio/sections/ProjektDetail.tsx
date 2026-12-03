import { useEffect, useMemo, useState } from 'react'
import { changeHodiny, HODINY_EVENT, loadHodiny, newId, pause, spent } from '../lib/hodiny'
import { sendJob, type Job } from '../lib/jobs'
import {
  addPodklad, deleteSubor, getProjekt, listSubory, local, onSubory, saveVystup, saveWebSize, setAktivny, updateProjekt,
  type Projekt, type Subor,
} from '../lib/projekty'
import { download, dur, nb, onDownload, skDate } from '../lib/util'
import { Nastroje } from './Section'
import { Icon, type IconName } from './Icon'

/** Jeden projekt: podklady → analýza → nástroje → výstupy. */

type Tab = 'podklady' | 'analyza' | 'nastroje' | 'vystupy'
const TABS: [Tab, string, IconName][] = [['podklady', 'Podklady', 'podklady'], ['analyza', 'Analýza', 'analyza'], ['nastroje', 'Nástroje', 'nastroje'], ['vystupy', 'Výstupy', 'vystupy']]
const DRUH: Record<string, string> = { vektor: 'Vektor', psd: 'PSD', obrazok: 'Fotka / obrázok', pdf: 'PDF / AI', text: 'Informácie', video: 'Video', iny: 'Iné' }

export function ProjektDetail({ id }: { id: string }) {
  const [p, setP] = useState<Projekt | null>(null)
  const [files, setFiles] = useState<Subor[]>([])
  const [here, setHere] = useState<Set<string>>(new Set())
  const [tab, setTab] = useState<Tab>('podklady')
  const [error, setError] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [uploading, setUploading] = useState(0)
  const [now, setNow] = useState(Date.now)

  async function reload() {
    try {
      const [proj, rows] = await Promise.all([getProjekt(id), listSubory(id)])
      setP(proj); setFiles(rows)
      if (proj) setNote((n) => n ?? proj.poznamka)
      if (proj) setAktivny(proj)
      const has = await Promise.all(rows.map((r) => local.has(r.id)))
      setHere(new Set(rows.filter((_, i) => has[i]).map((r) => r.id)))
    } catch (e) { setError((e as Error).message) }
  }
  useEffect(() => { void Promise.resolve().then(reload); return onSubory(() => void reload()) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Výstupy z nástrojov (tlačidlá „Stiahnuť“) sa ukladajú aj do tohto projektu.
  useEffect(() => {
    if (!p) return
    onDownload((blob, name) => { saveVystup(p, blob, name).catch((e: Error) => setError('Výstup sa neuložil do projektu: ' + e.message)) })
    return () => { onDownload(null); setAktivny(null) }
  }, [p])

  // Čas na projekte.
  useEffect(() => {
    const on = () => setNow(Date.now())
    window.addEventListener(HODINY_EVENT, on)
    const t = setInterval(on, 30000)
    return () => { window.removeEventListener(HODINY_EVENT, on); clearInterval(t) }
  }, [])

  const podklady = files.filter((f) => f.druh === 'podklad')
  const vystupy = files.filter((f) => f.druh !== 'podklad')

  if (error && !p) return <div className="ss-stack"><a className="ss-link" href="#/stullers-studio"><Icon name="spat" size={18} />Projekty</a><p className="ss-error">{error}</p></div>
  if (!p) return <p className="ss-muted">Načítavam projekt…</p>

  const task = loadHodiny().tasks.find((t) => !t.done && t.name.trim().toLowerCase() === p.nazov.trim().toLowerCase())
  const running = !!task?.running
  function timer() {
    changeHodiny((tasks, at) => {
      if (task?.running) return tasks.map((t) => pause(t, at))
      if (task) return tasks.map((t) => (t.id === task.id ? { ...t, running: at } : pause(t, at)))
      return [{ id: newId(), name: p!.nazov, sub: '', created: at, sessions: [], running: at, done: false }, ...tasks.map((t) => pause(t, at))]
    })
  }

  async function upload(list: FileList | null) {
    if (!list?.length) return
    setError(''); setUploading(list.length)
    for (const f of [...list]) {
      try { await addPodklad(p!.id, f) } catch (e) { setError(`${f.name}: ${(e as Error).message}`) }
      setUploading((n) => n - 1)
    }
  }

  async function tool(s: Subor, make: (f: File) => Job) {
    const f = await local.get(s.id)
    if (!f) { setError(`${s.nazov} je uložený v inom zariadení. Nahraj ho sem znova.`); return }
    setTab('nastroje')
    setTimeout(() => sendJob(make(f)), 120)
  }

  async function again(s: Subor) {
    const f = await local.get(s.id)
    if (f) download(f, s.nazov, false)
    else setError(`${s.nazov} je uložený v inom zariadení.`)
  }

  async function web(s: Subor) {
    setError('')
    try {
      const r = await saveWebSize(p!, s)
      if (r) download(r.blob, r.row.nazov, false)
    } catch (e) { setError((e as Error).message) }
  }

  async function remove(s: Subor) {
    if (!confirm(`Odstrániť ${s.nazov} z projektu?`)) return
    try { await deleteSubor(s.id) } catch (e) { setError((e as Error).message) }
  }

  return (
    <div className="ss-stack">
      <div className="ss-row">
        <a className="ss-link" href="#/stullers-studio"><Icon name="spat" size={18} />Projekty</a>
        <span className="ss-grow" />
        <button className={`ss-btn sm${running ? '' : ' ghost'}`} onClick={timer}>
          <Icon name={running ? 'pauza' : 'play'} size={17} />{running ? dur(spent(task!, now)) : task ? `Pokračovať (${dur(spent(task, now))})` : 'Pustiť čas'}
        </button>
      </div>
      <header className="ss-head left">
        <h1>{p.nazov}</h1>
        <p>{[p.klient, `založené ${skDate(new Date(p.created_at))}`].filter(Boolean).join(' · ')}</p>
      </header>

      <nav className="ss-tabs">
        {TABS.map(([t, label, ic]) => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
            <Icon name={ic} size={19} />{label}{t === 'podklady' && podklady.length ? ` ${podklady.length}` : ''}{t === 'vystupy' && vystupy.length ? ` ${vystupy.length}` : ''}
          </button>
        ))}
      </nav>
      {error && <p className="ss-error">{error}</p>}

      {tab === 'podklady' && (
        <div className="ss-stack">
          <label className="ss-drop">
            <input type="file" multiple onChange={(e) => { void upload(e.target.files); e.target.value = '' }} />
            <span className="ss-drop-in"><Icon name={uploading ? 'analyza' : 'podklady'} size={30} className={uploading ? 'ss-spin' : ''} />{uploading ? `Nahrávam a analyzujem… (${uploading})` : nb('Pridaj podklady: vektory, fotky, produkty, PSD, texty so zadaním. Aj z iCloudu.')}</span>
          </label>
          {!podklady.length && <p className="ss-muted">{nb('Po nahratí ti každý súbor hneď skontrolujem: rozmery, rozlíšenie pre tlač, farby, text v krivkách, obrysy.')}</p>}
          <ul className="ss-files">
            {podklady.map((s) => (
              <li key={s.id} className="ss-file">
                {s.nahlad ? <img src={s.nahlad} alt="" /> : <div className="ss-file-icon"><Icon name={s.tech.druh === 'text' ? 'text' : 'ponuky'} size={34} /></div>}
                <div className="ss-grow ss-stack tight">
                  <strong className="ss-name">{s.nazov}</strong>
                  <small className="ss-muted">{DRUH[s.tech.druh ?? 'iny']} · {s.tech.zhrnutie}{here.has(s.id) ? '' : ' · v inom zariadení'}</small>
                  {s.tech.farby && s.tech.farby.length > 0 && (
                    <div className="ss-row tight">{s.tech.farby.map((c) => <span key={c} className="ss-chip sm" style={{ background: c }} title={c} />)}</div>
                  )}
                  {(s.tech.pozor ?? []).map((t) => <small key={t} className="ss-warn">⚠ {t}</small>)}
                  {(s.tech.info ?? []).slice(1).map((t) => <small key={t} className="ss-muted">{t}</small>)}
                  {s.tech.text && <small className="ss-quote">{s.tech.text.slice(0, 280)}{s.tech.text.length > 280 ? '…' : ''}</small>}
                  <div className="ss-row tight">
                    {s.tech.druh === 'vektor' && /svg$/i.test(s.nazov) && <button className="ss-btn sm" onClick={() => void tool(s, (file) => ({ target: 'animacia-svg', file }))}>Animácia</button>}
                    {s.tech.druh === 'psd' && <button className="ss-btn sm" onClick={() => void tool(s, (file) => ({ target: 'animacia-psd', file }))}>Animácia</button>}
                    {s.tech.druh === 'obrazok' && <>
                      <button className="ss-btn sm" onClick={() => void tool(s, (file) => ({ target: 'mockupy', art: file }))}>Na mockup</button>
                      <button className="ss-btn sm ghost" onClick={() => void tool(s, (file) => ({ target: 'mockupy', photo: file }))}>Ako fotka</button>
                      <button className="ss-btn sm ghost" onClick={() => void tool(s, (file) => ({ target: 'separacie', file }))}>Separácie</button>
                    </>}
                    <button className="ss-btn sm ghost" onClick={() => void remove(s)} aria-label="Odstrániť"><Icon name="zavriet" size={16} /></button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === 'analyza' && <Analyza p={p} podklady={podklady} note={note ?? ''} setNote={setNote} />}

      {tab === 'nastroje' && (
        <div className="ss-stack">
          <p className="ss-muted">{nb('Výstupy z nástrojov sa po stiahnutí uložia aj do tohto projektu (Výstupy), s verziou v1, v2…')}</p>
          <Nastroje />
        </div>
      )}

      {tab === 'vystupy' && (
        <div className="ss-stack">
          {!vystupy.length && <p className="ss-muted">{nb('Zatiaľ nič. Výstupy pribudnú, keď v Nástrojoch niečo stiahneš.')}</p>}
          <ul className="ss-files">
            {vystupy.map((s) => (
              <li key={s.id} className="ss-file">
                {s.nahlad ? <img src={s.nahlad} alt="" /> : <div className="ss-file-icon"><Icon name="video" size={34} /></div>}
                <div className="ss-grow ss-stack tight">
                  <strong className="ss-name">{s.nazov}</strong>
                  <small className="ss-muted">{s.druh === 'web' ? 'web size · ' : ''}{s.tech.zhrnutie} · {skDate(new Date(s.created_at))}{here.has(s.id) ? '' : ' · v inom zariadení'}</small>
                  <div className="ss-row tight">
                    {here.has(s.id) && <button className="ss-btn sm" onClick={() => void again(s)}>Stiahnuť</button>}
                    {s.druh === 'vystup' && s.typ.startsWith('image/') && here.has(s.id) && <button className="ss-btn sm ghost" onClick={() => void web(s)}>Sprav náhľad (web size)</button>}
                    <button className="ss-btn sm ghost" onClick={() => void remove(s)} aria-label="Odstrániť"><Icon name="zavriet" size={16} /></button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {vystupy.some((s) => s.druh === 'web') && <Mail p={p} web={vystupy.filter((s) => s.druh === 'web')} />}
        </div>
      )}
    </div>
  )
}

function Analyza({ p, podklady, note, setNote }: { p: Projekt; podklady: Subor[]; note: string; setNote: (s: string) => void }) {
  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const s of podklady) c[s.tech.druh ?? 'iny'] = (c[s.tech.druh ?? 'iny'] ?? 0) + 1
    return c
  }, [podklady])
  const warnings = podklady.flatMap((s) => (s.tech.pozor ?? []).map((w) => ({ f: s.nazov, w })))
  const [saved, setSaved] = useState(false)

  return (
    <div className="ss-stack">
      <div className="ss-card">
        <strong className="ss-row tight"><Icon name="text" size={20} />Zadanie a poznámky</strong>
        <textarea className="ss-textarea" rows={4} value={note} placeholder="Čo klient chce, termín, rozmery, kde sa to použije…"
          onChange={(e) => { setNote(e.target.value); setSaved(false) }}
          onBlur={() => { if (note !== p.poznamka) updateProjekt(p.id, { poznamka: note }).then(() => { p.poznamka = note; setSaved(true) }).catch(() => {}) }} />
        {saved && <small className="ss-muted">Uložené.</small>}
      </div>

      <div className="ss-card">
        <strong className="ss-row tight"><Icon name="pantone" size={20} />Farby projektu</strong>
        {(p.farby ?? []).length ? (
          <ul className="ss-swatches">
            {(p.farby ?? []).map((f) => (
              <li key={f.code}>
                <span className="ss-chip" style={{ background: f.hex }} />
                <div className="ss-grow"><strong>{f.code}</strong><small className="ss-muted">{f.hex}</small></div>
                <button className="ss-btn sm ghost" aria-label="Odobrať" onClick={() => {
                  const farby = (p.farby ?? []).filter((x) => x.code !== f.code)
                  updateProjekt(p.id, { farby }).then(() => { p.farby = farby; window.dispatchEvent(new Event('stullers-studio-subory')) }).catch(() => {})
                }}><Icon name="zavriet" size={16} /></button>
              </li>
            ))}
          </ul>
        ) : <p className="ss-muted">{nb('Zatiaľ žiadne. V Nástrojoch → Pantone vyber farbu a daj „Do projektu“.')}</p>}
      </div>

      <div className="ss-card">
        <strong className="ss-row tight"><Icon name="tlac" size={20} />Technická kontrola</strong>
        {!podklady.length && <p className="ss-muted">Najprv pridaj podklady.</p>}
        {podklady.length > 0 && <p>{Object.entries(counts).map(([k, n]) => `${DRUH[k] ?? k}: ${n}`).join(' · ')}</p>}
        {warnings.length ? (
          <ul className="ss-plan">{warnings.map(({ f, w }, i) => <li key={i}><b>{f}</b>: {w}</li>)}</ul>
        ) : podklady.length > 0 && <p>{nb('✓ Nič podozrivé som nenašiel.')}</p>}
      </div>

      <div className="ss-card">
        <strong className="ss-row tight"><Icon name="analyza" size={20} />Obsahová analýza</strong>
        {p.analyza
          ? <div className="ss-analyza">{p.analyza}</div>
          : <p className="ss-muted">{nb(`Napíš mi v appke Claude „analyzuj projekt ${p.nazov}“. Pozriem si podklady a náhľady, zhodnotím ich a navrhnem, čo z nich spraviť. Analýza sa objaví tu.`)}</p>}
      </div>
    </div>
  )
}

function Mail({ p, web }: { p: Projekt; web: Subor[] }) {
  const [copied, setCopied] = useState(false)
  const text = nb([
    'Dobrý deň,',
    '',
    `posielam na kontrolu návrhy k projektu ${p.nazov}${p.klient ? ` pre ${p.klient}` : ''}.`,
    `V prílohe sú náhľady (${web.length}): ${web.map((s) => s.nazov).join(', ')}.`,
    '',
    'Prosím, pozrite si ich a dajte vedieť, či je všetko v poriadku, alebo čo upraviť.',
    '',
    'Ďakujem a pekný deň,',
    'Peter Štuller',
    'Štullers Creative',
  ].join('\n'))
  return (
    <div className="ss-card">
      <strong className="ss-row tight"><Icon name="mail" size={20} />Mail na kontrolu</strong>
      <textarea className="ss-textarea" rows={9} defaultValue={text} id="ss-mail" />
      <div className="ss-row">
        <button className="ss-btn sm" onClick={() => {
          const t = (document.getElementById('ss-mail') as HTMLTextAreaElement).value
          void navigator.clipboard?.writeText(t).then(() => setCopied(true))
        }}>{copied ? 'Skopírované ✓' : 'Kopírovať text'}</button>
        <button className="ss-btn sm ghost" onClick={() => web.forEach((s) => void local.get(s.id).then((f) => f && download(f, s.nazov, false)))}>Stiahnuť náhľady</button>
      </div>
      <small className="ss-muted">{nb('Náhľady priložíš z priečinka, kam ti Safari sťahuje (napríklad iCloud Drive / Stullers Projekty).')}</small>
    </div>
  )
}
