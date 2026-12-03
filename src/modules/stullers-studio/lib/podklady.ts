import { useEffect, useState } from 'react'
import { getAktivny, listSubory, local, onSubory, type Subor } from './projekty'

/** Podklady aktívneho projektu pre nástroje (sections/Zdroj.tsx). */

export type Filter = (s: Subor) => boolean
export const SVG: Filter = (s) => s.tech.druh === 'vektor' && /\.svg$/i.test(s.nazov)
export const PSD: Filter = (s) => s.tech.druh === 'psd'
export const OBRAZOK: Filter = (s) => s.tech.druh === 'obrazok'

/** Podklady aktívneho projektu (živý zoznam), alebo null mimo projektu. */
export function usePodklady() {
  const projekt = getAktivny()
  const pid = projekt?.id
  const [list, setList] = useState<Subor[] | null>(null)
  const [here, setHere] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!pid) return
    const st = { live: true }
    const load = async () => {
      const rows = (await listSubory(pid).catch(() => [])).filter((s) => s.druh === 'podklad')
      const has = await Promise.all(rows.map((s) => local.has(s.id)))
      if (!st.live) return
      setList(rows)
      setHere(new Set(rows.filter((_, i) => has[i]).map((s) => s.id)))
    }
    void load()
    const off = onSubory(() => void load())
    return () => { st.live = false; off() }
  }, [pid])
  return { projekt, list: projekt ? list ?? [] : null, here }
}

