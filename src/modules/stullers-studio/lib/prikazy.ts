import { runTool, type Attached } from './agent'
import { changeHodiny, loadHodiny, pause, spent } from './hodiny'
import { dur } from './util'

/**
 * Jednoduché príkazy bez AI (zadarmo, nič sa neposiela na server).
 * Rozumie pevným vetám po slovensky, s diakritikou aj bez nej. Keď vetu nepozná, vráti null
 * a asistent skúsi AI (ak je nastavený kľúč) alebo ukáže, aké príkazy pozná.
 */

export interface Result { text: string; tool: string }

/** Bez diakritiky a malými písmenami. Dĺžka ostáva rovnaká, takže sa dá krájať aj pôvodný text. */
const plain = (s: string) => s.normalize('NFC').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const SECTIONS: [RegExp, string][] = [
  [/hodin|cas|stopk/, 'hodiny'],
  [/tlac|separac|film/, 'tlac'],
  [/pantone|farb/, 'pantone'],
  [/psd/, 'animacia-psd'],
  [/animac|vektor|svg/, 'animacia-svg'],
  [/mockup|fotk|tric/, 'mockupy'],
  [/web/, 'web'],
  [/eshop|objednav/, 'eshop'],
  [/ponuk|zmluv/, 'ponuky'],
]

const FORMAT = (p: string) => (/story|stories|pribeh/.test(p) ? 'igs' : /desktop|pocitac|sirok/.test(p) ? 'desktop' : /\big\b|insta/.test(p) ? 'ig' : undefined)

/** „Divotraily, logo“ alebo „Divotraily - logo“ → názov a podnázov. */
function project(raw: string) {
  const [name, ...rest] = raw.replace(/[.!?]+$/, '').split(/\s*[,–-]\s*/)
  return { nazov: name.trim(), podnazov: rest.join(', ').trim() }
}

const lastOf = (files: Attached[], kinds: string[]) => {
  for (let i = files.length - 1; i >= 0; i--) if (kinds.includes(files[i].kind)) return i + 1
  return 0
}

/** Pre prípravy hovoríme priamo Petrovi (texty v runTool sú písané pre AI). */
const SAY: Record<string, string> = {
  priprav_animaciu: 'Animácia je pripravená, pozri náhľad a stiahni video.',
  priprav_mockup: 'Mockup je pripravený, návrh doladíš ťahaním v náhľade.',
  priprav_separacie: 'Separácie sú pripravené, stlač rozdelenie farieb a stiahni filmy.',
  otvor_sekciu: 'Otvorené.',
}

export const HELP = [
  'spusti čas Divotraily, logo',
  'pauza  ·  pokračuj  ·  ukonči',
  'pridaj 30 minút na Handrbolka',
  'koľko hodín som robil?',
  'otvor mockupy / animácie / separácie / Pantone',
  'pridaj Pantone 186 C #c8102e',
  's priloženým súborom: sprav animáciu na IG story · daj na tričko · sprav separácie 3 farby',
]

export function command(raw: string, files: Attached[]): Result | null {
  const text = raw.normalize('NFC').trim()
  const p = plain(text)
  const after = (re: RegExp) => { const m = re.exec(p); return m ? text.slice(m.index + m[0].length).trim() : '' }
  const run = (tool: string, input: Record<string, unknown>): Result => { const t = runTool(tool, input, files); return { tool, text: SAY[tool] ?? t } }

  // Hodiny: pauza, pokračuj, ukonči, spusti, pridaj čas, prehľad.
  if (/^(daj )?(pauz[au]?|pauzni|prestavka|zastav( (cas|stopky))?)\b/.test(p)) return run('hodiny_pauza', {})

  if (/^(pokracuj|pokracovat|pokracujeme|znova|zase)\b/.test(p)) {
    const { tasks } = loadHodiny()
    if (tasks.some((t) => t.running)) return { tool: 'hodiny_spusti', text: 'Stopky už bežia.' }
    const last = tasks.filter((t) => !t.done && t.sessions.length)
      .sort((a, b) => b.sessions[b.sessions.length - 1].end - a.sessions[a.sessions.length - 1].end)[0]
    if (!last) return { tool: 'hodiny_spusti', text: 'Nemám čo pustiť. Povedz napríklad „spusti čas Handrbolka“.' }
    changeHodiny((ts, at) => ts.map((t) => (t.id === last.id ? { ...t, running: at } : pause(t, at))))
    return { tool: 'hodiny_spusti', text: `Pokračujem: ${last.name}${last.sub ? ' · ' + last.sub : ''}.` }
  }

  if (/^(ukonci|ukoncit|stop|skonci|hotovo)\b/.test(p)) {
    const name = after(/^(ukonci|ukoncit|stop|skonci|hotovo)( (ulohu|projekt|cas|stopky))?( na)?/)
    if (name) return run('hodiny_ukonci', project(name))
    const run1 = loadHodiny().tasks.find((t) => t.running)
    if (!run1) return { tool: 'hodiny_ukonci', text: 'Nič nebeží. Povedz, ktorú úlohu ukončiť, napríklad „ukonči Handrbolka“.' }
    return run('hodiny_ukonci', { nazov: run1.name, podnazov: run1.sub })
  }

  const add = /^(pridaj|pripis|zapis)\s+(\d+(?:[,.]\d+)?)\s*(min|minut|minuty|minutu|m|hod|hodin|hodiny|hodinu|h)\b\s*(na|k|ku|do)?\s*/.exec(p)
  if (add) {
    const n = Number(add[2].replace(',', '.')) * (/^h/.test(add[3]) ? 60 : 1)
    const rest = text.slice(add[0].length).trim()
    if (!rest) return { tool: 'hodiny_pridaj_cas', text: 'Na ktorý projekt? Napríklad „pridaj 30 minút na Handrbolka“.' }
    return run('hodiny_pridaj_cas', { ...project(rest), minuty: Math.round(n) })
  }

  if (/^(spusti|pusti|zapni|zacni|start|startuj|zacinam|robim na)\b/.test(p)) {
    const name = after(/^(spusti|pusti|zapni|zacni|start|startuj|zacinam|robim na)( (cas|stopky|hodiny|meranie|projekt|ulohu))?( (na|pre))?/)
    if (!name) return { tool: 'hodiny_spusti', text: 'Na čo mám pustiť čas? Napríklad „spusti čas Divotraily, logo“.' }
    return run('hodiny_spusti', project(name))
  }

  if (/kolko (hodin|casu)|prehlad (hodin|casu)|co bezi|na com (som )?robil/.test(p)) {
    const now = Date.now()
    const { tasks } = loadHodiny()
    const running = tasks.find((t) => t.running)
    const d = new Date(now); d.setHours(0, 0, 0, 0)
    const week = d.getTime() - ((d.getDay() + 6) % 7) * 86400000
    let total = 0
    const per: Record<string, number> = {}
    for (const t of tasks) {
      const all = t.running ? [...t.sessions, { start: t.running, end: now }] : t.sessions
      for (const s of all) if (s.end > week) { const ms = s.end - Math.max(s.start, week); total += ms; per[t.name] = (per[t.name] ?? 0) + ms }
    }
    const top = Object.entries(per).filter(([, ms]) => ms >= 60000).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, ms]) => `${n} ${dur(ms)}`).join(', ')
    return {
      tool: 'hodiny_prehlad',
      text: [
        running ? `Beží ${running.name}${running.sub ? ' · ' + running.sub : ''} (${dur(spent(running, now))}).` : 'Nič nebeží.',
        total ? `Tento týždeň spolu ${dur(total)}: ${top}.` : 'Tento týždeň zatiaľ nič.',
      ].join(' '),
    }
  }

  // Pantone: „pridaj pantone 186 C #c8102e“
  if (/^(pridaj|uloz|zapis)\s+(farbu\s+)?pantone\b/.test(p)) {
    const hex = /#?([0-9a-f]{6})\b/i.exec(text.slice(p.indexOf('pantone') + 7))
    const code = text.slice(p.indexOf('pantone') + 7).replace(/#?[0-9a-f]{6}\b/i, '').replace(/\bfarba\b/i, '').trim()
    if (!code) return { tool: 'pantone_pridaj', text: 'Aký kód? Napríklad „pridaj Pantone 186 C #c8102e“.' }
    if (!hex) return { tool: 'pantone_pridaj', text: `Pridaj aj farbu v tvare #rrggbb, napríklad „pridaj Pantone ${code} #c8102e“.` }
    return run('pantone_pridaj', { kod: code, hex: '#' + hex[1].toLowerCase() })
  }

  // Otvor sekciu.
  if (/^(otvor|ukaz|chod (na|do)|prejdi (na|do))\b/.test(p)) {
    const rest = plain(after(/^(otvor|ukaz|chod (na|do)|prejdi (na|do))/))
    const hit = SECTIONS.find(([re]) => re.test(rest))
    if (hit) return run('otvor_sekciu', { sekcia: hit[1] })
  }

  // So súborom: animácia, separácie, mockup.
  if (/animac|rozpohyb|video/.test(p) && /^(sprav|urob|vyrob|priprav|daj)\b|animaci[ua]\b/.test(p)) {
    const svg = lastOf(files, ['svg']), psd = lastOf(files, ['psd'])
    const n = /psd/.test(p) && psd ? psd : Math.max(svg, psd)
    if (!n) return { tool: 'priprav_animaciu', text: 'Prilož cez 📎 SVG alebo PSD a povedz to znova.' }
    const motion = /zdola|hore/.test(p) ? 'up' : /zhora|dole/.test(p) ? 'down' : /zlava/.test(p) ? 'right' : /sprava/.test(p) ? 'left' : /zoom|priblizen/.test(p) ? 'zoom' : /pulz|pulse/.test(p) ? 'pulse' : /prelin|fade|objav/.test(p) ? 'fade' : undefined
    return run('priprav_animaciu', { zdroj: files[n - 1].kind, subor: n, format: FORMAT(p), pohyb: motion })
  }
  if (/separac|sietotlac|filmy/.test(p)) {
    const n = lastOf(files, ['obrazok'])
    if (!n) return { tool: 'priprav_separacie', text: 'Prilož cez 📎 obrázok (PNG alebo JPG) a povedz to znova.' }
    const count = /(\d+)\s*farb/.exec(p)
    return run('priprav_separacie', {
      subor: n, rezim: /pantone/.test(p) ? 'pantone' : 'auto', pocet_farieb: count ? Number(count[1]) : undefined,
      podtlac: /tmav|cier|podtlac/.test(p) ? true : undefined, farba_podkladu: /cier/.test(p) ? '#111111' : undefined,
    })
  }

  if (/mockup|na tric|na fotk|na mikin/.test(p)) {
    const imgs = files.map((f, i) => (f.kind === 'obrazok' ? i + 1 : 0)).filter(Boolean)
    if (!imgs.length) return { tool: 'priprav_mockup', text: 'Prilož cez 📎 návrh (PNG) a prípadne aj fotku a povedz to znova.' }
    const input = imgs.length >= 2 ? { fotka: imgs[imgs.length - 2], navrh: imgs[imgs.length - 1] } : { navrh: imgs[0] }
    return run('priprav_mockup', { ...input, format: FORMAT(p) })
  }
  return null
}
