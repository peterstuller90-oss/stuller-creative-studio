import { useEffect, useMemo, useState } from 'react'
import { clock, download, dur, load, save, skDate, skTime } from '../lib/util'

/** Time tracking: tasks (name + subname), play / pause / finish, and undo for the last step. */

interface Session { start: number; end: number }
interface Task {
  id: string
  name: string
  sub: string
  created: number
  sessions: Session[]
  /** Start of the running stretch, null when paused or finished. */
  running: number | null
  done: boolean
}
interface State { tasks: Task[]; history: Task[][] }

const KEY = 'stullers-studio.hodiny'
const MAX_UNDO = 40

const spent = (t: Task, now: number) =>
  t.sessions.reduce((sum, s) => sum + (s.end - s.start), 0) + (t.running ? now - t.running : 0)

const pause = (t: Task, now: number): Task =>
  t.running ? { ...t, sessions: [...t.sessions, { start: t.running, end: now }], running: null } : t

export function Hodiny() {
  const [state, setState] = useState<State>(() => load<State>(KEY, { tasks: [], history: [] }))
  const [now, setNow] = useState(Date.now())
  const [name, setName] = useState('')
  const [sub, setSub] = useState('')
  const [showDone, setShowDone] = useState(false)

  const anyRunning = state.tasks.some((t) => t.running)
  useEffect(() => {
    if (!anyRunning) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [anyRunning])
  useEffect(() => save(KEY, state), [state])

  /** Every change keeps the previous list, so "Vrátiť naspäť" can bring it back. */
  const change = (fn: (tasks: Task[], at: number) => Task[]) =>
    setState((s) => {
      const at = Date.now()
      setNow(at)
      return { tasks: fn(s.tasks, at), history: [...s.history, s.tasks].slice(-MAX_UNDO) }
    })

  const undo = () =>
    setState((s) => {
      if (!s.history.length) return s
      const prev = s.history[s.history.length - 1]
      // A stretch that was running stays running from its original start (no lost time).
      return { tasks: prev, history: s.history.slice(0, -1) }
    })

  const start = (id: string) =>
    change((tasks, at) => tasks.map((t) => (t.id === id ? { ...t, running: at, done: false } : pause(t, at))))
  const stop = (id: string) => change((tasks, at) => tasks.map((t) => (t.id === id ? pause(t, at) : t)))
  const finish = (id: string) =>
    change((tasks, at) => tasks.map((t) => (t.id === id ? { ...pause(t, at), done: true } : t)))
  const reopen = (id: string) => change((tasks) => tasks.map((t) => (t.id === id ? { ...t, done: false } : t)))
  const remove = (id: string) => change((tasks) => tasks.filter((t) => t.id !== id))

  const create = () => {
    const n = name.trim()
    if (!n) return
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    change((tasks, at) => [
      { id, name: n, sub: sub.trim(), created: at, sessions: [], running: at, done: false },
      ...tasks.map((t) => pause(t, at)),
    ])
    setSub('')
  }

  const running = state.tasks.find((t) => t.running)
  const open = state.tasks.filter((t) => !t.done)
  const done = state.tasks.filter((t) => t.done)
  const names = useMemo(() => [...new Set(state.tasks.map((t) => t.name))], [state.tasks])

  // Totals per project (task name), for the overview.
  const projects = useMemo(() => {
    const m = new Map<string, number>()
    for (const t of state.tasks) m.set(t.name, (m.get(t.name) ?? 0) + spent(t, now))
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [state.tasks, now])

  const exportCsv = () => {
    const rows = [['Úloha', 'Podnázov', 'Dátum', 'Od', 'Do', 'Minúty']]
    for (const t of state.tasks) {
      const all = t.running ? [...t.sessions, { start: t.running, end: Date.now() }] : t.sessions
      for (const s of all) rows.push([t.name, t.sub, skDate(s.start), skTime(s.start), skTime(s.end), String(Math.round((s.end - s.start) / 60000))])
    }
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/ /g, ' ').replace(/"/g, '""')}"`).join(';')).join('\n')
    download(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }), `hodiny-${new Date().toISOString().slice(0, 10)}.csv`)
  }

  return (
    <div className="ss-stack">
      {running ? (
        <div className="ss-now">
          <small>Práve beží</small>
          <strong>{running.name}{running.sub && <span> · {running.sub}</span>}</strong>
          <div className="ss-clock">{clock(spent(running, now))}</div>
          <div className="ss-row">
            <button className="ss-btn" onClick={() => stop(running.id)}>Pauza</button>
            <button className="ss-btn ghost" onClick={() => finish(running.id)}>Ukončiť</button>
          </div>
        </div>
      ) : (
        <p className="ss-muted">Nič nebeží. Vytvor úlohu alebo pusti niektorú zo zoznamu.</p>
      )}

      <div className="ss-card">
        <div className="ss-grid2">
          <label className="ss-field">
            <span>Názov (projekt)</span>
            <input value={name} onChange={(e) => setName(e.target.value)} list="ss-task-names" placeholder="napr. Divotraily" />
            <datalist id="ss-task-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
          </label>
          <label className="ss-field">
            <span>Podnázov (úloha)</span>
            <input value={sub} onChange={(e) => setSub(e.target.value)} placeholder="napr. logo, 2. kolo" onKeyDown={(e) => e.key === 'Enter' && create()} />
          </label>
        </div>
        <div className="ss-row">
          <button className="ss-btn" onClick={create} disabled={!name.trim()}>Vytvoriť a pustiť</button>
          <button className="ss-btn ghost" onClick={undo} disabled={!state.history.length}>Vrátiť naspäť</button>
        </div>
      </div>

      {open.length > 0 && (
        <ul className="ss-list">
          {open.map((t) => (
            <li key={t.id} className={t.running ? 'on' : ''}>
              <div className="ss-grow">
                <strong>{t.name}</strong>{t.sub && <small> · {t.sub}</small>}
                <div className="ss-muted">{dur(spent(t, now))} · od {skDate(t.created)}</div>
              </div>
              {t.running
                ? <button className="ss-btn sm" onClick={() => stop(t.id)}>Pauza</button>
                : <button className="ss-btn sm" onClick={() => start(t.id)}>Pustiť</button>}
              <button className="ss-btn sm ghost" onClick={() => finish(t.id)}>Ukončiť</button>
            </li>
          ))}
        </ul>
      )}

      {projects.length > 0 && (
        <div className="ss-card">
          <strong>Spolu na projektoch</strong>
          <ul className="ss-totals">
            {projects.map(([n, ms]) => <li key={n}><span>{n}</span><span>{dur(ms)}</span></li>)}
          </ul>
          <div className="ss-row">
            <button className="ss-btn sm ghost" onClick={exportCsv}>Stiahnuť prehľad (CSV)</button>
            {done.length > 0 && <button className="ss-btn sm ghost" onClick={() => setShowDone((v) => !v)}>{showDone ? 'Skryť ukončené' : `Ukončené (${done.length})`}</button>}
          </div>
        </div>
      )}

      {showDone && done.length > 0 && (
        <ul className="ss-list">
          {done.map((t) => (
            <li key={t.id} className="done">
              <div className="ss-grow">
                <strong>{t.name}</strong>{t.sub && <small> · {t.sub}</small>}
                <div className="ss-muted">{dur(spent(t, now))}</div>
              </div>
              <button className="ss-btn sm ghost" onClick={() => reopen(t.id)}>Otvoriť znova</button>
              <button className="ss-btn sm ghost" onClick={() => remove(t.id)} aria-label="Zmazať">Zmazať</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
