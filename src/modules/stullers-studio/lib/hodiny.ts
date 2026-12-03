import { load, save } from './util'

/** Time tracking data, shared by the Hodiny section and the assistant (both change the same list). */

export interface Session { start: number; end: number }
export interface Task {
  id: string
  name: string
  sub: string
  created: number
  sessions: Session[]
  /** Start of the running stretch, null when paused or finished. */
  running: number | null
  done: boolean
}
export interface State { tasks: Task[]; history: Task[][] }

export const KEY = 'stullers-studio.hodiny'
/** Fired after the assistant changes the list, so the Hodiny section reloads it. */
export const HODINY_EVENT = 'stullers-studio-hodiny'
export const MAX_UNDO = 40

export const spent = (t: Task, now: number) =>
  t.sessions.reduce((sum, s) => sum + (s.end - s.start), 0) + (t.running ? now - t.running : 0)

export const pause = (t: Task, now: number): Task =>
  t.running ? { ...t, sessions: [...t.sessions, { start: t.running, end: now }], running: null } : t

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export const loadHodiny = () => load<State>(KEY, { tasks: [], history: [] })

/** Change the stored list outside the section. Keeps undo history, so "Vrátiť naspäť" undoes it too. */
export function changeHodiny(fn: (tasks: Task[], at: number) => Task[]) {
  const s = loadHodiny()
  const at = Date.now()
  save(KEY, { tasks: fn(s.tasks, at), history: [...s.history, s.tasks].slice(-MAX_UNDO) })
  window.dispatchEvent(new Event(HODINY_EVENT))
}
