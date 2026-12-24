# Stullers Creative Studio

Jedna appka pre všetky Štullers appky: jedno prihlásenie, jeden dizajn (font Barlow Medium, Štullers farby), jeden Supabase projekt („stullers home“).

## Čo je vnútri
| Časť | Stav |
|---|---|
| Stullers Home (rodinné úlohy) | v hube (`src/modules/home`) |
| Ponuky (cenové ponuky a zmluvy) | v hube (`src/modules/ponuky`) |
| Handrbolka Studio, Atelier Studio | v hube ako pôvodné appky (`public/apps/<id>/`), neskôr spoločné Studio s témami |
| Stullers Studio (pracovné nástroje) | v hube (`src/modules/stullers-studio`): rátanie hodín, separácie na sieťotlač + štandardy tlače EÚ, Pantone farby, animácia zo SVG a PSD, mockupy (formáty 1280×1600, 1280×2275, 3840×2400). Dáta zatiaľ v prehliadači (localStorage). Upload na web a objednávky z eshopu pripravujeme |
| Stullers Social | v hube ako pôvodná appka (`public/apps/social/`) |
| Hudy Packaging | v hube (`public/apps/hudy/`), CMYK šablóna .ai sa nahrá raz tlačidlom Šablóna (nie je v repozitári) |
| Učiteľ 2.0 (diktáty z vybraných slov) | v hube (`public/apps/ucitel/`), otvorí sa aj bez prihlásenia (`#/ucitel`), dáta v `diktat_results` a `diktat_payouts` (`supabase/ucitel/diktaty.sql`). Banku viet kontroluje `node tools/check-ucitel-bank.mjs` |
| Anglina (anglické slovíčka pre Ota) | v hube (`public/apps/anglina/`), bez prihlásenia (`#/anglina`), dáta v `anglina_events` (`supabase/anglina/anglina.sql`). Slovíčka kontroluje `node tools/check-anglina.mjs` |
| Tlačiareň (Epson L3270) | v hube (`public/apps/tlaciaren/`), otvorí program bežiaci na Macu v domácej sieti (repozitár `stullers-tlaciaren`). Adresu si pamätá prehliadač, spoločná sa dá doplniť do `PREDVOLENA` |
| VJ Engine (audio-reaktívne vizuály pre iPad/iPhone) | samostatná stránka `public/apps/vj/` (jeden súbor `index.html`, bez knižníc), otvára sa v novom okne kvôli mikrofónu a celej obrazovke, offline cez vlastný `sw.js`. Presety v `vj_presets` (`supabase/vj/vj.sql`). Ovládanie z iPhonu bez internetu cez `vj_server.py` (návod na začiatku `index.html`) |
| VJ Player (jednoduchý prehrávač videí na projekciu) | samostatná stránka `public/apps/vj-player/` (jeden súbor, bez knižníc). Režim VÝSTUP (čistý obraz) a OVLÁDAČ (iPhone/iPad/Mac) spárované 6-miestnym kódom cez Supabase Realtime, na tom istom zariadení cez BroadcastChannel. Galéria = Storage bucket `vj-designs/designs`, videá sa cachujú na výstupe pre offline |

## Ako to funguje
- `src/App.tsx` – prihlásenie (rodinné profily s PIN, alebo e-mail), úvodná obrazovka s dlaždicami, otváranie modulov na `#/<id>`.
- `src/apps.ts` – zoznam appiek na úvodnej obrazovke a kto ich vidí (rodičia, deti, ostatní).
- `src/modules/<id>/` – každá appka má vlastný priečinok. Jej CSS sa automaticky obmedzí na `.mod-<id>` (pozri `vite.config.ts`), takže sa appky navzájom nerozbijú.
- `public/apps/<id>/` – pôvodné samostatné appky skopírované do hubu (bez vlastného service workera, UI vo fonte Barlow cez `public/hub-ui-font.css`). Zdieľajú prihlásenie s hubom, lebo bežia na rovnakej adrese.
- `src/lib/supabase.ts` – jeden spoločný Supabase klient pre všetky moduly.
- `supabase/` – SQL a Edge Functions jednotlivých modulov.

## Projekty v Stullers Studio

Hlavné menu Stullers Studia sú projekty (`src/modules/stullers-studio/sections/Projekty.tsx`, `ProjektDetail.tsx`). Projekt má záložky Podklady, Analýza, Nástroje a Výstupy.

- **Supabase** (`supabase/home/studio-projekty.sql`, iba rodičia): tabuľky `studio_projekty` a `studio_subory` s názvami, technickou analýzou a malými náhľadmi (JPEG ~30 KB). Obsahovú analýzu zapisuje Claude do `studio_projekty.analyza`.
- **Celé súbory** ostávajú v zariadení (IndexedDB), výstupy sa navyše stiahnu. V Safari si nastav priečinok na sťahovanie, napríklad iCloud Drive / Stullers Projekty.
- **Technická analýza** (`lib/analyza.ts`) sa spraví sama po nahratí: rozmery, DPI pre tlač, RGB/CMYK, farby, text v krivkách, obrysy, vrstvy PSD.
- **Výstupy**: všetko stiahnuté z nástrojov v otvorenom projekte sa uloží ako `projekt-popis-v1.png`, `-v2`…; „Sprav náhľad“ uloží JPEG do web size a pod ním je text mailu na kontrolu.

## Asistent v Stullers Studio (AI agent)

**Príkazy bez AI (zadarmo):** tlačidlo 🎤 najprv skúsi pevné príkazy v `src/modules/stullers-studio/lib/prikazy.ts` (spusti čas X, pauza, pokračuj, ukonči, pridaj 30 minút na X, koľko hodín, otvor sekciu, pridaj Pantone kód #hex, s priloženým súborom animácia / separácie / tričko). Bežia v prehliadači, nič neposielajú na server. AI sa volá len pri vete, ktorej príkazy nerozumejú, a bez `ANTHROPIC_API_KEY` vtedy asistent ukáže zoznam príkazov.
- V Stullers Studio je v rohu tlačidlo 🎤. Peter píše alebo diktuje, čo z čoho spraviť, prikladá súbory (systémový výber, teda aj iCloud Drive a Google Drive) a asistent pripraví animáciu, mockup alebo separácie, pustí stopky na hodinách, pridá Pantone farbu. Odpovedať vie aj nahlas.
- Agent = Claude v slučke s nástrojmi. Slučka beží v prehliadači (`src/modules/stullers-studio/lib/agent.ts`), lebo tam sú súbory aj dáta appky. Edge Function `asistent` (`supabase/asistent/functions/asistent`) drží kľúč `ANTHROPIC_API_KEY`, pokyny a zoznam nástrojov a robí jedno kolo naraz. Používať ju smie iba rodič.
- Nový nástroj: popis v `TOOLS` vo funkcii a vykonanie v `runTool` v `lib/agent.ts`. Sekcie dostávajú prácu cez `lib/jobs.ts`. Nasadenie funkcie: `supabase functions deploy asistent`.

## Bezpečnosť
- V kóde je iba verejný (publishable) Supabase kľúč. Dáta chráni prihlásenie a RLS pravidlá v databáze.
- Tajné kľúče (napr. pre notifikácie) sú v Supabase → Edge Functions → Secrets, nikdy v repozitári.

## Spustenie
```
npm install
npm run dev
```
Po zlúčení do `main` sa appka sama nasadí na GitHub Pages (`.github/workflows/deploy.yml`).
