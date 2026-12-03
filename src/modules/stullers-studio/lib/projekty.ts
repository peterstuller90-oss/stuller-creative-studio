import { supabase } from '../../../lib/supabase'
import { analyzuj, mb, nahladVystupu, webSize, type Tech } from './analyza'
import { slug } from './util'

/**
 * Projekty v Stullers Studio.
 * Supabase (tabuľky studio_projekty a studio_subory): názvy, analýzy, technické údaje a malé náhľady,
 * takže projekty vidíš na každom zariadení. Celé súbory ostávajú v zariadení (IndexedDB),
 * výstupy sa navyše stiahnu (v Safari do nastaveného priečinka, napríklad iCloud Drive / Stullers Projekty).
 */

export interface FarbaProjektu { code: string; hex: string }
export interface Projekt { id: string; nazov: string; klient: string; poznamka: string; analyza: string; archiv: boolean; farby?: FarbaProjektu[]; created_at: string; updated_at: string }
export type DruhSuboru = 'podklad' | 'vystup' | 'web'
export interface Subor { id: string; projekt_id: string; druh: DruhSuboru; nazov: string; typ: string; velkost: number; tech: Partial<Tech>; nahlad: string | null; created_at: string }

const SUBORY_EVENT = 'stullers-studio-subory'
const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message) }

export async function listProjekty(): Promise<Projekt[]> {
  const { data, error } = await supabase.from('studio_projekty').select('*').order('updated_at', { ascending: false })
  fail(error)
  return (data ?? []) as Projekt[]
}

export async function getProjekt(id: string): Promise<Projekt | null> {
  const { data, error } = await supabase.from('studio_projekty').select('*').eq('id', id).maybeSingle()
  fail(error)
  return data as Projekt | null
}

export async function createProjekt(nazov: string, klient: string, poznamka = ''): Promise<Projekt> {
  const { data, error } = await supabase.from('studio_projekty').insert({ nazov: nazov.trim(), klient: klient.trim(), poznamka }).select('*').single()
  fail(error)
  return data as Projekt
}

export async function updateProjekt(id: string, patch: Partial<Pick<Projekt, 'nazov' | 'klient' | 'poznamka' | 'analyza' | 'archiv' | 'farby'>>) {
  const { error } = await supabase.from('studio_projekty').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
  fail(error)
}

export async function listSubory(projektId: string): Promise<Subor[]> {
  const { data, error } = await supabase.from('studio_subory').select('*').eq('projekt_id', projektId).order('created_at', { ascending: true })
  fail(error)
  return (data ?? []) as Subor[]
}

export async function deleteSubor(id: string) {
  const { error } = await supabase.from('studio_subory').delete().eq('id', id)
  fail(error)
  await local.del(id)
  window.dispatchEvent(new Event(SUBORY_EVENT))
}

export function onSubory(fn: () => void) {
  window.addEventListener(SUBORY_EVENT, fn)
  return () => window.removeEventListener(SUBORY_EVENT, fn)
}

async function addRow(projektId: string, druh: DruhSuboru, blob: Blob, nazov: string, tech: Partial<Tech>, nahlad: string | null): Promise<Subor> {
  const { data, error } = await supabase.from('studio_subory').insert({
    projekt_id: projektId, druh, nazov, typ: blob.type, velkost: blob.size, tech, nahlad,
  }).select('*').single()
  fail(error)
  const row = data as Subor
  await local.put(row.id, blob, nazov)
  await supabase.from('studio_projekty').update({ updated_at: new Date().toISOString() }).eq('id', projektId)
  window.dispatchEvent(new Event(SUBORY_EVENT))
  return row
}

/** Nahrá podklad: technická analýza, malý náhľad do Supabase, celý súbor do zariadenia. */
export async function addPodklad(projektId: string, file: File) {
  const { tech, nahlad } = await analyzuj(file)
  return addRow(projektId, 'podklad', file, file.name, tech, nahlad)
}

/** Ďalšie číslo verzie pre rovnaký základ názvu: logo-mockup-v1, v2, v3… */
export function nextName(existing: string[], base: string, ext: string) {
  const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-v(\\d+)\\.`, 'i')
  const max = existing.reduce((m, n) => Math.max(m, Number(re.exec(n)?.[1] ?? 0)), 0)
  return `${base}-v${max + 1}.${ext}`
}

/** Jednotné pomenovanie: projekt-popis-v1.png */
export async function saveVystup(p: Projekt, blob: Blob, name: string): Promise<Subor> {
  const ext = name.split('.').pop() || 'bin'
  const popis = slug(name.replace(/\.[^.]+$/, ''))
  const proj = slug(p.nazov)
  const base = popis.startsWith(proj) ? popis : `${proj}-${popis}`
  const existing = (await listSubory(p.id)).filter((s) => s.druh === 'vystup').map((s) => s.nazov)
  const nazov = nextName(existing, base, ext)
  const thumb = await nahladVystupu(blob)
  return addRow(p.id, 'vystup', blob, nazov, { zhrnutie: `${ext.toUpperCase()} · ${mb(blob.size)}` }, thumb)
}

/** „Sprav náhľad“: JPEG do web size (dlhšia strana 2000 px). */
export async function saveWebSize(p: Projekt, zdroj: Subor): Promise<{ row: Subor; blob: Blob } | null> {
  const f = await local.get(zdroj.id)
  if (!f) throw new Error('Celý súbor je v inom zariadení, náhľad sprav tam.')
  const blob = await webSize(f)
  if (!blob) throw new Error('Z tohto súboru sa náhľad spraviť nedá (len obrázky).')
  const nazov = zdroj.nazov.replace(/\.[^.]+$/, '') + '-web.jpg'
  const thumb = await nahladVystupu(blob)
  return { row: await addRow(p.id, 'web', blob, nazov, { zhrnutie: `JPEG · ${mb(blob.size)}` }, thumb), blob }
}

/** Pridá farbu do projektu (bez duplicít). Vracia nový zoznam farieb. */
export async function addFarba(id: string, f: FarbaProjektu): Promise<FarbaProjektu[]> {
  const p = await getProjekt(id)
  if (!p) throw new Error('Projekt sa nenašiel.')
  const farby = [...(p.farby ?? []).filter((x) => x.code !== f.code), f]
  await updateProjekt(id, { farby })
  if (aktivny?.id === id) aktivny = { ...aktivny, farby }
  window.dispatchEvent(new Event(SUBORY_EVENT))
  return farby
}

// ───────── Aktívny projekt: kam idú výstupy z nástrojov ─────────

let aktivny: Projekt | null = null
export const setAktivny = (p: Projekt | null) => { aktivny = p }
export const getAktivny = () => aktivny

// ───────── Celé súbory v zariadení (IndexedDB) ─────────

const DB = 'stullers-studio-subory'
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('files')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then((d) => new Promise<T>((resolve, reject) => {
    const req = fn(d.transaction('files', mode).objectStore('files'))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  }))
}

export const local = {
  put: (id: string, blob: Blob, name: string) => tx('readwrite', (s) => s.put({ blob, name }, id)).then(() => undefined),
  get: async (id: string): Promise<File | null> => {
    const v = await tx<{ blob: Blob; name: string } | undefined>('readonly', (s) => s.get(id)).catch(() => undefined)
    return v ? new File([v.blob], v.name, { type: v.blob.type }) : null
  },
  del: (id: string) => tx('readwrite', (s) => s.delete(id)).then(() => undefined).catch(() => undefined),
  has: async (id: string) => (await tx<IDBValidKey | undefined>('readonly', (s) => s.getKey(id)).catch(() => undefined)) !== undefined,
}
