import type { ReactNode } from 'react'
import { Animacia } from './sections/Animacia'
import { Asistent } from './sections/Asistent'
import { Hodiny } from './sections/Hodiny'
import { Mockupy } from './sections/Mockupy'
import { Pantone } from './sections/Pantone'
import { Tlac } from './sections/Tlac'
import { nb } from './lib/util'
import './index.css'

/** Stullers studio: work tools for Štullers projects. Every section starts folded. */

function Section({ id, title, note, children }: { id: string; title: string; note: string; children: ReactNode }) {
  return (
    <details className="ss-section" id={`ss-${id}`}>
      <summary>
        <span className="ss-grow">{title}</span>
        <small>{note}</small>
      </summary>
      <div className="ss-body">{children}</div>
    </details>
  )
}

function Soon({ text, steps }: { text: string; steps: string[] }) {
  return (
    <div className="ss-stack">
      <p>{nb(text)}</p>
      <ul className="ss-plan">{steps.map((s) => <li key={s}>{nb(s)}</li>)}</ul>
    </div>
  )
}

export default function App() {
  return (
    <main className="ss-page">
      <header className="ss-head">
        <h1>Stullers studio</h1>
        <p>{nb('Príprava do tlače, animácie, mockupy a čas na projektoch')}</p>
      </header>

      <Section id="hodiny" title="Rátanie hodín" note="čas na projektoch"><Hodiny /></Section>
      <Section id="tlac" title="Príprava do tlače" note="separácie, štandardy EÚ"><Tlac /></Section>
      <Section id="pantone" title="Pantone" note="naše farby"><Pantone /></Section>
      <Section id="animacia-svg" title="Animácia z vektoru" note="SVG → video"><Animacia source="svg" /></Section>
      <Section id="animacia-psd" title="Animácia z PSD" note="PSD → video"><Animacia source="psd" /></Section>
      <Section id="mockupy" title="Mockupy" note="návrh na fotke"><Mockupy /></Section>
      <Section id="web" title="Upload na web" note="pripravujeme">
        <Soon
          text="Web stullerscreative.com ešte nie je spustený, preto zatiaľ len plán:"
          steps={[
            'Hotovú prácu (obrázky, video, popis) označíš v studiu ako „na web“.',
            'Studio ju pošle do adminu webu (/admin) a ten ju pridá do galérie.',
            'Prepojíme, keď bude web spustený na Websupporte.',
          ]}
        />
      </Section>
      <Section id="eshop" title="Objednávky z eshopu" note="pripravujeme">
        <Soon
          text="Objednávky z eshopu na stullerscreative.com sa budú zobrazovať tu. Plán:"
          steps={[
            'Formulár objednávky na webe: meno, e-mail, telefón, produkt, veľkosť, počet kusov, poznámka.',
            'Objednávka príde sem do zoznamu so stavom: nová, vo výrobe, odoslaná.',
            'Z objednávky sa dá jedným ťuknutím spraviť ponuka v Ponukách.',
          ]}
        />
      </Section>
      <Section id="ponuky" title="Ponuky" note="cenové ponuky a zmluvy">
        <div className="ss-stack">
          <p>{nb('Ponuky s licenciami a zmluvou sú v samostatnej appke Ponuky.')}</p>
          <a className="ss-btn" href="#/ponuky">Otvoriť Ponuky</a>
        </div>
      </Section>
      <Asistent />
    </main>
  )
}
