import type { ReactNode } from 'react'
import { Animacia } from './Animacia'
import { Mockupy } from './Mockupy'
import { Pantone } from './Pantone'
import { Tlac } from './Tlac'
import { Icon, type IconName } from './Icon'

/** A folded section with an id "ss-<id>", so the assistant and projects can open it (lib/jobs.ts). */
export function Section({ id, title, note, icon, children, open }: { id: string; title: string; note: string; icon: IconName; children: ReactNode; open?: boolean }) {
  return (
    <details className="ss-section" id={`ss-${id}`} open={open}>
      <summary>
        <span className="ss-tile"><Icon name={icon} /></span>
        <span className="ss-sum">
          <span className="ss-sum-title">{title}</span>
          <small>{note}</small>
        </span>
      </summary>
      <div className="ss-body">{children}</div>
    </details>
  )
}

/** The work tools, the same in a project and in the quick mode. */
export function Nastroje() {
  return (
    <>
      <Section id="tlac" icon="tlac" title="Príprava do tlače" note="separácie, štandardy EÚ"><Tlac /></Section>
      <Section id="animacia-svg" icon="vektor" title="Animácia z vektoru" note="SVG → video"><Animacia source="svg" /></Section>
      <Section id="animacia-psd" icon="vrstvy" title="Animácia z PSD" note="PSD → video"><Animacia source="psd" /></Section>
      <Section id="mockupy" icon="tricko" title="Mockupy" note="návrh na fotke"><Mockupy /></Section>
      <Section id="pantone" icon="pantone" title="Pantone" note="naše farby"><Pantone /></Section>
    </>
  )
}
