import type { ReactNode } from 'react'
import { Animacia } from './Animacia'
import { Mockupy } from './Mockupy'
import { Pantone } from './Pantone'
import { Tlac } from './Tlac'

/** A folded section with an id "ss-<id>", so the assistant and projects can open it (lib/jobs.ts). */
export function Section({ id, title, note, children, open }: { id: string; title: string; note: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="ss-section" id={`ss-${id}`} open={open}>
      <summary>
        <span className="ss-grow">{title}</span>
        <small>{note}</small>
      </summary>
      <div className="ss-body">{children}</div>
    </details>
  )
}

/** The work tools, the same in a project and in the quick mode. */
export function Nastroje() {
  return (
    <>
      <Section id="tlac" title="Príprava do tlače" note="separácie, štandardy EÚ"><Tlac /></Section>
      <Section id="animacia-svg" title="Animácia z vektoru" note="SVG → video"><Animacia source="svg" /></Section>
      <Section id="animacia-psd" title="Animácia z PSD" note="PSD → video"><Animacia source="psd" /></Section>
      <Section id="mockupy" title="Mockupy" note="návrh na fotke"><Mockupy /></Section>
      <Section id="pantone" title="Pantone" note="naše farby"><Pantone /></Section>
    </>
  )
}
