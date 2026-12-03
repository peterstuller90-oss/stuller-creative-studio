import type Anthropic from '@anthropic-ai/sdk'
import { supabase } from '../../../lib/supabase'
import { dur, skDate } from './util'
import { changeHodiny, loadHodiny, newId, pause, spent } from './hodiny'
import { addSpot, loadPalette } from './palette'
import { openSection, sendJob } from './jobs'
import { STANDARDS } from './standards'

/**
 * Asistent v Stullers Studio: AI agent, ktorý počúva, čo z čoho spraviť.
 *
 * Agentová slučka beží tu v prehliadači:
 *   1. Pošleme rozhovor na server (Edge Function „asistent“), ten zavolá Clauda s pevným zoznamom nástrojov.
 *   2. Claude vráti buď text (hotovo), alebo „zavolaj nástroj X s týmito údajmi“.
 *   3. Nástroj spustíme tu (súbory, hodiny aj Pantone sú v tomto prehliadači), výsledok pridáme
 *      do rozhovoru a ideme znova na bod 1. Najviac MAX_KROKOV kôl.
 * Server drží kľúč k AI a zoznam nástrojov, prehliadač ich iba vykonáva.
 */

type Block = Anthropic.ContentBlockParam
export type Msg = Anthropic.MessageParam
export interface Attached { file: File; kind: string; info: string }

export const MAX_KROKOV = 10

const dayKey = (t: number) => skDate(t)
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()

/** Náhľad obrázka pre Clauda (menší JPEG), aby vedel, čo je fotka a čo návrh. */
export async function thumbnail(file: File): Promise<Block | null> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return null
  const img = await createImageBitmap(file).catch(() => null)
  if (!img) return null
  const k = Math.min(1, 768 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(img, 0, 0, c.width, c.height)
  const data = c.toDataURL('image/jpeg', 0.8).split(',')[1]
  return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }
}

export async function describe(file: File): Promise<Attached> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const kind = ext === 'svg' || file.type === 'image/svg+xml' ? 'svg' : ext === 'psd' ? 'psd' : file.type.startsWith('image/') ? 'obrazok' : 'iny'
  let info = `${(file.size / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
  if (kind === 'obrazok') {
    const img = await createImageBitmap(file).catch(() => null)
    if (img) info += `, ${img.width} × ${img.height} px`
  }
  return { file, kind, info }
}

/** Vykoná jeden nástroj. Vracia text pre Clauda; chybu hodí ako výnimku. */
export function runTool(name: string, input: Record<string, unknown>, files: Attached[]): string {
  const file = (n: unknown, kinds: string[]) => {
    const f = files[Number(n) - 1]
    if (!f) throw new Error(`Súbor č. ${n} neexistuje. Priložené: ${files.length}.`)
    if (!kinds.includes(f.kind)) throw new Error(`Súbor č. ${n} (${f.file.name}) je ${f.kind}, tu treba ${kinds.join(' alebo ')}.`)
    return f.file
  }
  const num = (v: unknown) => (typeof v === 'number' ? v : undefined)

  switch (name) {
    case 'subory':
      return files.length ? JSON.stringify(files.map((f, i) => ({ cislo: i + 1, nazov: f.file.name, typ: f.kind, info: f.info }))) : 'Žiadne priložené súbory.'

    case 'priprav_animaciu': {
      const zdroj = input.zdroj === 'psd' ? 'psd' : 'svg'
      sendJob({
        target: zdroj === 'psd' ? 'animacia-psd' : 'animacia-svg', file: file(input.subor, [zdroj]),
        format: String(input.format ?? ''), seconds: num(input.dlzka_s), inSec: num(input.nabeh_s), stagger: num(input.odstup_s),
        bg: typeof input.pozadie === 'string' ? input.pozadie : undefined,
        fit: input.vyplnit === true ? 'cover' : input.vyplnit === false ? 'contain' : undefined,
        preset: typeof input.pohyb === 'string' ? input.pohyb : undefined,
      })
      return 'Animácia je pripravená v sekcii Animácia. Peter skontroluje náhľad a stiahne video.'
    }
    case 'priprav_mockup':
      sendJob({
        target: 'mockupy',
        photo: input.fotka ? file(input.fotka, ['obrazok']) : undefined,
        art: input.navrh ? file(input.navrh, ['obrazok']) : undefined,
        format: String(input.format ?? ''), x: num(input.x), y: num(input.y), size: num(input.velkost), rot: num(input.rotacia),
        blend: typeof input.nasobenie === 'boolean' ? input.nasobenie : undefined, opacity: num(input.krytie),
      })
      return 'Mockup je pripravený v sekcii Mockupy. Návrh sa dá doladiť ťahaním v náhľade.'
    case 'priprav_separacie':
      sendJob({
        target: 'separacie', file: file(input.subor, ['obrazok']),
        mode: input.rezim === 'pantone' ? 'pantone' : 'auto', count: num(input.pocet_farieb),
        underbase: typeof input.podtlac === 'boolean' ? input.podtlac : undefined,
        paper: typeof input.farba_podkladu === 'string' ? input.farba_podkladu : undefined,
      })
      return 'Separácie sú pripravené v sekcii Príprava do tlače. Peter stlačí tlačidlo na rozdelenie farieb a stiahne filmy.'

    case 'hodiny_prehlad': {
      const now = Date.now()
      const { tasks } = loadHodiny()
      const projekty: Record<string, string> = {}
      const dni: Record<string, number> = {}
      for (const t of tasks) {
        projekty[t.name] = dur((tasks.filter((x) => x.name === t.name).reduce((s, x) => s + spent(x, now), 0)))
        const all = t.running ? [...t.sessions, { start: t.running, end: now }] : t.sessions
        for (const s of all) if (now - s.start < 14 * 86400000) dni[dayKey(s.start)] = (dni[dayKey(s.start)] ?? 0) + (s.end - s.start)
      }
      return JSON.stringify({
        bezi: tasks.filter((t) => t.running).map((t) => `${t.name}${t.sub ? ' · ' + t.sub : ''}`),
        otvorene: tasks.filter((t) => !t.done).map((t) => ({ nazov: t.name, podnazov: t.sub, cas: dur(spent(t, now)), od: skDate(t.created) })),
        ukoncene: tasks.filter((t) => t.done).length,
        spolu_na_projektoch: projekty,
        posledne_dni: Object.fromEntries(Object.entries(dni).map(([d, ms]) => [d, dur(ms)])),
      })
    }
    case 'hodiny_spusti': {
      const n = String(input.nazov ?? '').trim(), sub = String(input.podnazov ?? '').trim()
      if (!n) throw new Error('Chýba názov projektu.')
      let msg = ''
      changeHodiny((tasks, at) => {
        const hit = tasks.find((t) => !t.done && norm(t.name) === norm(n) && norm(t.sub) === norm(sub))
        msg = hit ? `Pustené stopky: ${hit.name}${hit.sub ? ' · ' + hit.sub : ''}.` : `Nová úloha a pustené stopky: ${n}${sub ? ' · ' + sub : ''}.`
        if (hit) return tasks.map((t) => (t.id === hit.id ? { ...t, running: at } : pause(t, at)))
        return [{ id: newId(), name: n, sub, created: at, sessions: [], running: at, done: false }, ...tasks.map((t) => pause(t, at))]
      })
      return msg
    }
    case 'hodiny_pauza': {
      const run = loadHodiny().tasks.find((t) => t.running)
      if (!run) return 'Nič nebeží.'
      changeHodiny((tasks, at) => tasks.map((t) => pause(t, at)))
      return `Pauza: ${run.name}${run.sub ? ' · ' + run.sub : ''}.`
    }
    case 'hodiny_ukonci': {
      const n = norm(input.nazov), sub = norm(input.podnazov)
      const hit = loadHodiny().tasks.filter((t) => !t.done && norm(t.name) === n && (!sub || norm(t.sub) === sub))
      if (!hit.length) throw new Error('Taká otvorená úloha nie je.')
      changeHodiny((tasks, at) => tasks.map((t) => (hit.some((h) => h.id === t.id) ? { ...pause(t, at), done: true } : t)))
      return `Ukončené: ${hit.map((t) => t.name + (t.sub ? ' · ' + t.sub : '')).join(', ')}.`
    }
    case 'hodiny_pridaj_cas': {
      const n = String(input.nazov ?? '').trim(), sub = String(input.podnazov ?? '').trim()
      const min = Math.round(Number(input.minuty))
      if (!n || !(min > 0 && min <= 16 * 60)) throw new Error('Treba názov a 1 až 960 minút.')
      const day = typeof input.datum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.datum) ? new Date(input.datum + 'T18:00') : null
      changeHodiny((tasks, at) => {
        const end = day && day.getTime() < at ? day.getTime() : at
        const s = { start: end - min * 60000, end }
        const hit = tasks.find((t) => norm(t.name) === norm(n) && norm(t.sub) === norm(sub))
        if (hit) return tasks.map((t) => (t.id === hit.id ? { ...t, sessions: [...t.sessions, s] } : t))
        return [{ id: newId(), name: n, sub, created: s.start, sessions: [s], running: null, done: false }, ...tasks]
      })
      return `Pridané ${min} min na ${n}${sub ? ' · ' + sub : ''}.`
    }

    case 'pantone_zoznam': {
      const p = loadPalette()
      return p.length ? JSON.stringify(p.map((s) => ({ kod: s.code, hex: s.hex, poznamka: s.note }))) : 'Zoznam Pantone farieb je prázdny.'
    }
    case 'pantone_pridaj': {
      const hex = String(input.hex ?? '')
      if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error('Farba musí byť v tvare #rrggbb.')
      const s = addSpot(String(input.kod ?? ''), hex, typeof input.poznamka === 'string' ? input.poznamka : undefined)
      return `Pridaná farba ${s.code} (${s.hex}).`
    }
    case 'tlac_standardy':
      return JSON.stringify(STANDARDS)
    case 'otvor_sekciu':
      openSection(String(input.sekcia))
      return 'Sekcia je otvorená.'
    default:
      throw new Error('Neznámy nástroj ' + name)
  }
}


/**
 * Jedno kolo rozhovoru: pošle správy, spúšťa nástroje, kým Claude neskončí.
 * onStep hlási každý nástroj, aby bolo v chate vidieť, čo agent robí.
 */
export async function runAgent(messages: Msg[], files: Attached[], onStep: (name: string) => void): Promise<{ messages: Msg[]; text: string }> {
  const msgs = [...messages]
  for (let krok = 0; krok < MAX_KROKOV; krok++) {
    const { data, error } = await supabase.functions.invoke('asistent', { body: { messages: msgs } })
    if (error || !data?.content) {
      let kod = data?.error as string | undefined
      try { kod ??= (await (error as { context?: Response })?.context?.json())?.error } catch { /* bez tela */ }
      throw new Error(kod ?? 'Asistent teraz neodpovedá, skús to o chvíľu.')
    }
    const content = data.content as Anthropic.ContentBlock[]
    msgs.push({ role: 'assistant', content: content as unknown as Block[] })
    const text = content.filter((b) => b.type === 'text').map((b) => (b as Anthropic.TextBlock).text).join('\n').trim()
    if (data.stop_reason !== 'tool_use') return { messages: msgs, text: text || 'Hotovo.' }

    const results: Anthropic.ToolResultBlockParam[] = []
    for (const b of content) {
      if (b.type !== 'tool_use') continue
      onStep(b.name)
      try {
        results.push({ type: 'tool_result', tool_use_id: b.id, content: runTool(b.name, b.input as Record<string, unknown>, files) })
      } catch (e) {
        results.push({ type: 'tool_result', tool_use_id: b.id, content: 'Chyba: ' + (e as Error).message, is_error: true })
      }
    }
    msgs.push({ role: 'user', content: results })
  }
  return { messages: msgs, text: 'Zastavil som sa, lebo to trvalo príliš veľa krokov. Skús to napísať jednoduchšie.' }
}
