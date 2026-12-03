import { useEffect } from 'react'

/**
 * Plynulé rozbaľovanie sekcií (<details class="ss-section">) aj v Safari.
 * Animuje iba výšku a priehľadnosť jedného prvku na 280 ms (Web Animations API), nič iné sa neprekresľuje.
 * Pri „obmedziť pohyb“ v systéme sa sekcia otvorí hneď. openSection() z asistenta otvára bez animácie.
 */

const MS = 280
const EASE = 'cubic-bezier(0.42, 0, 0.58, 1)'

function toggle(d: HTMLDetailsElement) {
  const body = d.querySelector<HTMLElement>(':scope > .ss-body')
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!body || still || !body.animate) { d.open = !d.open; return }
  if (d.dataset.anim) return
  d.dataset.anim = '1'
  const done = () => { delete d.dataset.anim; body.style.overflow = '' }
  body.style.overflow = 'hidden'
  if (!d.open) {
    d.open = true
    const h = body.offsetHeight
    body.animate([{ height: '0px', opacity: 0 }, { height: `${h}px`, opacity: 1 }], { duration: MS, easing: EASE }).onfinish = done
  } else {
    const h = body.offsetHeight
    const a = body.animate([{ height: `${h}px`, opacity: 1 }, { height: '0px', opacity: 0 }], { duration: MS * 0.8, easing: EASE })
    a.onfinish = () => { d.open = false; done() }
  }
}

export function useFold() {
  useEffect(() => {
    const on = (e: MouseEvent) => {
      const s = (e.target as Element).closest('summary')
      const d = s?.parentElement
      if (!s || !(d instanceof HTMLDetailsElement) || !d.classList.contains('ss-section')) return
      e.preventDefault()
      toggle(d)
    }
    document.addEventListener('click', on)
    return () => document.removeEventListener('click', on)
  }, [])
}
