import './index.css'
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { APPS } from '../../apps'

// Stullers Asistent: chat s AI agentom pre všetky appky v Studiu.
// Samotný agent (slučka s nástrojmi) beží na serveri: supabase/asistent/functions/asistent.
// Táto obrazovka iba posiela správy a ukazuje odpovede.

interface Msg {
  role: 'user' | 'assistant'
  text: string
  kroky?: string[]
  otvor?: string[]
  chyba?: boolean
}

// Ľudské názvy nástrojov, aby bolo vidieť, čo agent robil.
const KROKY: Record<string, string> = {
  zoznam_rodiny: 'pozrel rodinu',
  zoznam_uloh: 'pozrel zoznam úloh',
  otvorene_ulohy: 'pozrel otvorené úlohy',
  pridel_ulohu: 'pridelil úlohu',
  vytvor_vlastnu_ulohu: 'vytvoril vlastnú úlohu',
  ponuky_zoznam: 'pozrel ponuky',
  ponuky_cennik: 'pozrel cenník',
  ucenie_vysledky: 'pozrel výsledky učenia',
  otvor_appku: 'ponúkol appku',
}

const NAPADY = [
  'Kto má čo otvorené doma?',
  'Oto zajtra vynesie smeti a naloží umývačku',
  'Ako sa Otovi tento týždeň darilo v diktátoch?',
  'Ktoré ponuky ešte čakajú na odpoveď?',
  'Navrhni text na post o letnom ateliéri',
]

const CHYBY: Record<string, string> = {
  chyba_kluc: 'Asistentovi chýba kľúč k AI (ANTHROPIC_API_KEY v Supabase).',
  odmietnute: 'Na toto asistent neodpovie.',
}

export default function App() {
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs, busy])

  async function send(sprava: string) {
    sprava = sprava.trim()
    if (!sprava || busy) return
    const historia = msgs.filter((m) => !m.chyba).map(({ role, text }) => ({ role, text }))
    setMsgs((m) => [...m, { role: 'user', text: sprava }])
    setText('')
    setBusy(true)
    const { data, error } = await supabase.functions.invoke('asistent', { body: { sprava, historia } })
    setBusy(false)
    if (error || !data?.odpoved) {
      let kod = data?.error as string | undefined
      try { kod ??= (await (error as { context?: Response })?.context?.json())?.error } catch { /* bez tela */ }
      setMsgs((m) => [...m, { role: 'assistant', text: CHYBY[kod ?? ''] ?? kod ?? 'Asistent teraz neodpovedá, skús to o chvíľu.', chyba: true }])
      return
    }
    setMsgs((m) => [...m, { role: 'assistant', text: data.odpoved, kroky: data.kroky, otvor: data.otvor }])
  }

  return (
    <main className="chat">
      {msgs.length === 0 && (
        <div className="intro card">
          <h1>Ahoj, som Stullers Asistent</h1>
          <p className="muted">Pomôžem s úlohami doma, ponukami, učením aj textami do grafiky. Skús napríklad:</p>
          <div className="ideas">
            {NAPADY.map((n) => <button key={n} className="idea" onClick={() => send(n)}>{n}</button>)}
          </div>
        </div>
      )}

      <ul className="msgs">
        {msgs.map((m, i) => (
          <li key={i} className={`msg ${m.role}${m.chyba ? ' err' : ''}`}>
            <div className="bubble">{m.text}</div>
            {m.kroky && m.kroky.length > 0 && (
              <div className="steps">{[...new Set(m.kroky)].map((k) => KROKY[k] ?? k).join(' · ')}</div>
            )}
            {m.otvor?.map((id) => {
              const app = APPS.find((a) => a.id === id)
              return app ? <a key={id} className="open-app" href={`#/${id}`}>Otvoriť {app.name} ›</a> : null
            })}
          </li>
        ))}
        {busy && <li className="msg assistant"><div className="bubble typing"><span /><span /><span /></div></li>}
      </ul>
      <div ref={endRef} />

      <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(text) }}>
        <textarea value={text} rows={1} maxLength={2000} placeholder="Napíš asistentovi…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(text) } }} />
        <button className="send" disabled={busy || !text.trim()} aria-label="Poslať">↑</button>
      </form>
    </main>
  )
}
