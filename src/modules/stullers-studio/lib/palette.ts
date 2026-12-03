import { useEffect, useState } from 'react'
import { load, save } from './util'

/** Peter's own Pantone colors (code + screen color), shared by the Pantone list and the separations. */
export interface Spot { id: string; code: string; hex: string; note?: string }

const KEY = 'stullers-studio.pantone'
const EVENT = 'stullers-studio-palette'

export function usePalette() {
  const [spots, setSpots] = useState<Spot[]>(() => load<Spot[]>(KEY, []))
  useEffect(() => {
    const on = () => setSpots(load<Spot[]>(KEY, []))
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  const update = (next: Spot[]) => {
    save(KEY, next)
    setSpots(next)
    window.dispatchEvent(new Event(EVENT))
  }
  return [spots, update] as const
}

export const loadPalette = () => load<Spot[]>(KEY, [])

/** Add a color outside the Pantone section (the assistant). The section updates through the same event. */
export function addSpot(code: string, hex: string, note?: string): Spot {
  const c = code.trim()
  const spot: Spot = { id: Date.now().toString(36), code: /^pantone/i.test(c) ? c.replace(/^pantone/i, 'PANTONE') : `PANTONE ${c}`, hex, note: note?.trim() || undefined }
  save(KEY, [...loadPalette(), spot])
  window.dispatchEvent(new Event(EVENT))
  return spot
}
