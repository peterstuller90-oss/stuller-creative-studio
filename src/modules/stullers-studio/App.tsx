import { useEffect, useState } from 'react'
import { Asistent } from './sections/Asistent'
import { Hodiny } from './sections/Hodiny'
import { Nastroje, Section } from './sections/Section'
import { Projekty } from './sections/Projekty'
import { ProjektDetail } from './sections/ProjektDetail'
import { nb } from './lib/util'
import { useFold } from './lib/fold'
import './index.css'

/**
 * Stullers studio: hlavné menu sú projekty. V projekte sú podklady, analýza, nástroje a výstupy.
 * Nástroje bez projektu sú v „Rýchly nástroj“. Adresa: #/stullers-studio/p/<id> otvorí projekt.
 */

const projektId = () => /^#\/stullers-studio\/p\/([0-9a-f-]{36})/.exec(location.hash)?.[1] ?? null

function Soon({ text, steps }: { text: string; steps: string[] }) {
  return (
    <div className="ss-stack">
      <p>{nb(text)}</p>
      <ul className="ss-plan">{steps.map((s) => <li key={s}>{nb(s)}</li>)}</ul>
    </div>
  )
}

export default function App() {
  useFold()
  const [id, setId] = useState(projektId)
  useEffect(() => {
    const on = () => setId(projektId())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [id])

  if (id) {
    return (
      <main className="ss-page">
        <ProjektDetail id={id} key={id} />
        <Asistent />
      </main>
    )
  }

  return (
    <main className="ss-page">
      <header className="ss-head">
        <h1>Stullers studio</h1>
        <p>{nb('Tvoje projekty: podklady, analýza, nástroje a výstupy na jednom mieste')}</p>
      </header>

      <Projekty />

      <h2 className="ss-h2">Ďalšie</h2>
      <Section id="hodiny" icon="hodiny" title="Rátanie hodín" note="čas na projektoch"><Hodiny /></Section>
      <Section id="rychly" icon="rychly" title="Rýchly nástroj" note="bez projektu">
        <div className="ss-stack">
          <p className="ss-muted">{nb('Na rýchle veci, pri ktorých netreba zakladať projekt. Výstupy sa iba stiahnu.')}</p>
          <Nastroje />
        </div>
      </Section>
      <Section id="ponuky" icon="ponuky" title="Ponuky" note="cenové ponuky a zmluvy">
        <div className="ss-stack">
          <p>{nb('Ponuky s licenciami a zmluvou sú v samostatnej appke Ponuky.')}</p>
          <a className="ss-btn" href="#/ponuky">Otvoriť Ponuky</a>
        </div>
      </Section>
      <Section id="web" icon="web" title="Upload na web" note="pripravujeme">
        <Soon
          text="Web stullerscreative.com ešte nie je spustený, preto zatiaľ len plán:"
          steps={[
            'Hotovú prácu (obrázky, video, popis) označíš v studiu ako „na web“.',
            'Studio ju pošle do adminu webu (/admin) a ten ju pridá do galérie.',
            'Prepojíme, keď bude web spustený na Websupporte.',
          ]}
        />
      </Section>
      <Section id="eshop" icon="eshop" title="Objednávky z eshopu" note="pripravujeme">
        <Soon
          text="Objednávky z eshopu na stullerscreative.com sa budú zobrazovať tu. Plán:"
          steps={[
            'Formulár objednávky na webe: meno, e-mail, telefón, produkt, veľkosť, počet kusov, poznámka.',
            'Objednávka príde sem do zoznamu so stavom: nová, vo výrobe, odoslaná.',
            'Z objednávky sa dá jedným ťuknutím spraviť ponuka v Ponukách.',
          ]}
        />
      </Section>
      <Asistent />
    </main>
  )
}
