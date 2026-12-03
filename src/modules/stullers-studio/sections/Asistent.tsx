import { useEffect, useRef, useState } from 'react'
import type Anthropic from '@anthropic-ai/sdk'
import { describe, runAgent, thumbnail, type Attached, type Msg } from '../lib/agent'
import { command, HELP } from '../lib/prikazy'
import { load, save } from '../lib/util'
import { Icon } from './Icon'

/**
 * Plávajúce tlačidlo s asistentom: rozhovor odkiaľkoľvek v Stullers Studio.
 * Píšeš alebo hovoríš (mikrofón), prikladáš súbory (iCloud, Google Drive, fotky cez systémový výber)
 * a asistent pripraví animáciu, mockup alebo separácie. Odpovedať vie aj nahlas.
 */

interface Line { role: 'user' | 'assistant'; text: string; steps?: string[]; error?: boolean }

const STEP: Record<string, string> = {
  subory: 'pozrel súbory', priprav_animaciu: 'pripravil animáciu', priprav_mockup: 'pripravil mockup',
  priprav_separacie: 'pripravil separácie', hodiny_prehlad: 'pozrel hodiny', hodiny_spusti: 'pustil stopky',
  hodiny_pauza: 'dal pauzu', hodiny_ukonci: 'ukončil úlohu', hodiny_pridaj_cas: 'pridal čas',
  pantone_zoznam: 'pozrel Pantone', pantone_pridaj: 'pridal farbu', tlac_standardy: 'pozrel štandardy tlače', otvor_sekciu: 'otvoril sekciu',
}
const PREPARES = new Set(['priprav_animaciu', 'priprav_mockup', 'priprav_separacie', 'otvor_sekciu'])
const ERRORS: Record<string, string> = {
  chyba_kluc: 'Tomuto bez AI nerozumiem. Viem tieto príkazy:\n• ' + HELP.join('\n• ') + '\n\nZložitejšie zadania mi povedz v appke Claude.',
  odmietnute: 'Na toto asistent neodpovie.',
  len_rodicia: 'Asistent je zatiaľ iba pre rodičov.',
}
const IDEAS = [
  'Spusti čas Divotraily, logo',
  'Pauza',
  'Pokračuj',
  'Koľko hodín som robil?',
  'Sprav animáciu na IG story, prvky zdola',
  'Otvor mockupy',
]

type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null }
const SpeechRec = (window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }).SpeechRecognition
  ?? (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition

function speak(text: string) {
  if (!('speechSynthesis' in window)) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'sk-SK'
  const voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('sk'))
  if (voice) u.voice = voice
  speechSynthesis.speak(u)
}

export function Asistent() {
  const [open, setOpen] = useState(false)
  const [small, setSmall] = useState(false)
  const [lines, setLines] = useState<Line[]>([])
  const [history, setHistory] = useState<Msg[]>([])
  const [files, setFiles] = useState<Attached[]>([])
  const [pending, setPending] = useState<Attached[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [steps, setSteps] = useState<string[]>([])
  const [listening, setListening] = useState(false)
  const [voice, setVoice] = useState(() => load('stullers-studio.asistent-hlas', false))
  const rec = useRef<Recognition | null>(null)
  const end = useRef<HTMLDivElement | null>(null)
  const sendRef = useRef<(t: string) => void>(() => {})

  useEffect(() => save('stullers-studio.asistent-hlas', voice), [voice])
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }) }, [lines, steps, busy, small])

  async function attach(list: FileList | null) {
    if (!list?.length) return
    const added = await Promise.all([...list].map(describe))
    setPending((p) => [...p, ...added])
  }

  async function send(raw: string) {
    const msg = raw.trim()
    if ((!msg && !pending.length) || busy) return
    const all = [...files, ...pending]

    // Najprv jednoduché príkazy bez AI: zadarmo a hneď.
    let local: ReturnType<typeof command> = null
    try { local = msg ? command(msg, all) : null } catch (e) { local = { tool: '', text: (e as Error).message } }
    if (local) {
      const shown = [msg, ...pending.map((a) => `📎 ${a.file.name}`)].filter(Boolean).join('\n')
      setLines((l) => [...l, { role: 'user', text: shown }, { role: 'assistant', text: local.text, steps: local.tool ? [local.tool] : [] }])
      setFiles(all); setPending([]); setText('')
      if (PREPARES.has(local.tool)) setSmall(true)
      if (voice) speak(local.text)
      return
    }
    const content: Anthropic.ContentBlockParam[] = []
    for (const [i, a] of pending.entries()) {
      const n = files.length + i + 1
      content.push({ type: 'text', text: `Priložený súbor č. ${n}: ${a.file.name} (${a.kind}, ${a.info})` })
      const th = await thumbnail(a.file)
      if (th) content.push(th)
    }
    content.push({ type: 'text', text: msg || 'Pozri priložené súbory.' })
    const shown = [msg, ...pending.map((a) => `📎 ${a.file.name}`)].filter(Boolean).join('\n')
    setLines((l) => [...l, { role: 'user', text: shown }])
    setFiles(all); setPending([]); setText(''); setBusy(true); setSteps([])
    const got: string[] = []
    try {
      const res = await runAgent([...history, { role: 'user', content }], all, (name) => {
        got.push(name); setSteps([...got])
        if (PREPARES.has(name)) setSmall(true)
      })
      setHistory(res.messages)
      setLines((l) => [...l, { role: 'assistant', text: res.text, steps: got }])
      if (voice) speak(res.text)
    } catch (e) {
      const k = (e as Error).message
      setLines((l) => [...l, { role: 'assistant', text: ERRORS[k] ?? k, error: true }])
    }
    setBusy(false); setSteps([])
  }
  useEffect(() => { sendRef.current = send })

  function mic() {
    if (!SpeechRec) { setLines((l) => [...l, { role: 'assistant', text: 'Tento prehliadač nevie diktovať priamo. Použi mikrofón na klávesnici.', error: true }]); return }
    if (listening) { rec.current?.stop(); return }
    speechSynthesis?.cancel()
    const r = new SpeechRec()
    r.lang = 'sk-SK'; r.interimResults = true; r.continuous = false
    let said = ''
    r.onresult = (e) => {
      said = [...Array.from(e.results)].map((x) => x[0].transcript).join(' ')
      setText(said)
    }
    r.onend = () => { setListening(false); if (said.trim()) sendRef.current(said) }
    r.onerror = () => setListening(false)
    rec.current = r
    setListening(true)
    r.start()
  }

  function reset() {
    setLines([]); setHistory([]); setFiles([]); setPending([])
  }

  if (!open) {
    return <button className="ss-fab" onClick={() => setOpen(true)} aria-label="Asistent"><Icon name="mic" size={28} /></button>
  }

  return (
    <div className={`ss-chat${small ? ' small' : ''}`}>
      <header className="ss-chat-head" onClick={() => small && setSmall(false)}>
        <strong className="ss-grow">Asistent{small && busy ? ' · pracuje…' : ''}</strong>
        <button className={`ss-icon${voice ? ' on' : ''}`} onClick={(e) => { e.stopPropagation(); setVoice(!voice); if (voice) speechSynthesis?.cancel() }} aria-label="Odpovede nahlas" title="Odpovede nahlas">{voice ? '🔊' : '🔈'}</button>
        {!small && lines.length > 0 && <button className="ss-icon" onClick={reset} aria-label="Nový rozhovor" title="Nový rozhovor">↺</button>}
        <button className="ss-icon" onClick={(e) => { e.stopPropagation(); setSmall(!small) }} aria-label={small ? 'Zväčšiť' : 'Zmenšiť'}>{small ? '▴' : '▾'}</button>
        <button className="ss-icon" onClick={(e) => { e.stopPropagation(); setOpen(false); setSmall(false) }} aria-label="Zavrieť"><Icon name="zavriet" size={18} /></button>
      </header>

      {!small && (
        <div className="ss-chat-body">
          {lines.length === 0 && (
            <div className="ss-stack">
              <p className="ss-muted">Povedz alebo napíš príkaz, napríklad tieto. Súbor pridáš cez 📎 (aj z iCloudu alebo Google Drive).</p>
              {IDEAS.map((i) => <button key={i} className="ss-idea" onClick={() => setText(i)}>{i}</button>)}
            </div>
          )}
          <ul className="ss-msgs">
            {lines.map((m, i) => (
              <li key={i} className={`ss-msg ${m.role}${m.error ? ' err' : ''}`}>
                <div className="ss-bubble">{m.text}</div>
                {m.steps && m.steps.length > 0 && <small className="ss-muted">{[...new Set(m.steps)].map((s) => STEP[s] ?? s).join(' · ')}</small>}
              </li>
            ))}
            {busy && (
              <li className="ss-msg assistant">
                <div className="ss-bubble ss-typing"><span /><span /><span /></div>
                {steps.length > 0 && <small className="ss-muted">{[...new Set(steps)].map((s) => STEP[s] ?? s).join(' · ')}</small>}
              </li>
            )}
          </ul>
          <div ref={end} />
        </div>
      )}

      {!small && (
        <>
          {pending.length > 0 && (
            <div className="ss-chips">
              {pending.map((a, i) => (
                <span key={i} className="ss-chip-file">📎 {a.file.name}<button onClick={() => setPending(pending.filter((_, j) => j !== i))} aria-label="Odobrať">✕</button></span>
              ))}
            </div>
          )}
          <form className="ss-composer" onSubmit={(e) => { e.preventDefault(); void send(text) }}>
            <label className="ss-icon big" aria-label="Pridať súbor">
              <Icon name="podklady" size={22} /><input type="file" multiple accept="image/*,.svg,.psd" onChange={(e) => { void attach(e.target.files); e.target.value = '' }} hidden />
            </label>
            <textarea value={text} rows={1} placeholder={listening ? 'Počúvam…' : 'Napíš alebo povedz…'} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(text) } }} />
            <button type="button" className={`ss-icon big${listening ? ' rec' : ''}`} onClick={mic} aria-label="Hovoriť"><Icon name="mic" size={22} /></button>
            <button className="ss-icon big send" disabled={busy || (!text.trim() && !pending.length)} aria-label="Poslať">↑</button>
          </form>
        </>
      )}
    </div>
  )
}
