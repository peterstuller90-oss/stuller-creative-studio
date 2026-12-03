/** Print standards checklist (EU), shown in Príprava do tlače and read by the assistant. */
export const STANDARDS: { title: string; items: string[] }[] = [
  {
    title: 'Sieťotlač (textil, plagáty)',
    items: [
      'Každá farba má vlastný film, 100 % čierna na bielom (pozitív).',
      'Registračné krížiky na každom filme na rovnakom mieste.',
      'Najtenšia čiara aspoň 0,3 až 0,5 mm, najmenší text cca 6 až 8 bodov.',
      'Presah farieb (trapping) 0,1 až 0,3 mm, aby nevznikli biele medzery.',
      'Raster pre fotky a prechody 35 až 55 lpi, uhol 22,5°.',
      'Sieťovina: hrubý textil 43 až 77 nití/cm, jemné detaily 90 až 120 nití/cm.',
      'Tmavý textil: najprv podtlač bielou, farby nad ňou.',
      'Farby pomenované presne podľa Pantone (napr. PANTONE 7621 C).',
    ],
  },
  {
    title: 'Ofset a digitálna tlač (EÚ, ISO 12647-2)',
    items: [
      'Farebný profil: natieraný papier PSO Coated v3 (FOGRA51), nenatieraný PSO Uncoated v3 (FOGRA52). Staršie tlačiarne ešte ISO Coated v2 (FOGRA39).',
      'Celkové krytie farieb (TAC): natieraný do 300 %, nenatieraný do 260 až 280 %, noviny do 240 %.',
      'Rozlíšenie 300 ppi pri 100 % veľkosti, veľkoformát (bannery) 100 až 150 ppi.',
      'Spadávka 3 mm (bannery 5 až 10 mm), dôležité veci aspoň 3 až 5 mm od orezu.',
      'Export do PDF/X-4 (alebo PDF/X-1a, ak to tlačiareň chce), písma vložené alebo v krivkách.',
      'Čierny text 100 K s preťahom (overprint), veľké čierne plochy sýta čierna napr. C60 M40 Y40 K100.',
      'Biela nikdy s preťahom. Priame farby nastavené ako spot, nie CMYK.',
      'Orezové značky a popis súboru (názov, verzia, profil).',
    ],
  },
  {
    title: 'DTF, sublimácia a potlač textilu digitálne',
    items: [
      'PNG s priehľadným pozadím, 300 dpi v skutočnej veľkosti.',
      'Žiadne polopriehľadné okraje, ak tlačiareň nepovie inak.',
      'Farby v RGB (sRGB), tlačiareň si ich prevedie sama.',
    ],
  },
]
