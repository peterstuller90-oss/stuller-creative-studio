// Asistent v Stullers Studio: AI agent, ktorý počúva, čo z čoho spraviť.
//
// Ako agent funguje:
//   1. Prehliadač pošle rozhovor sem. Táto funkcia zavolá Clauda s pevným zoznamom NÁSTROJOV.
//   2. Claude odpovie textom (hotovo), alebo žiadosťou „zavolaj nástroj X s týmito údajmi“.
//   3. Prehliadač nástroj vykoná (súbory, hodiny a Pantone sú v ňom), pridá výsledok do rozhovoru
//      a pošle ho sem znova. Tejto slučke sa hovorí agentová slučka (src/modules/stullers-studio/lib/agent.ts).
//
// Prečo je slučka v prehliadači: súbory z iCloudu či Drive, video export aj hodiny žijú v prehliadači.
// Tu na serveri je iba to, čo musí byť skryté: kľúč k AI, pokyny pre agenta a zoznam nástrojov.
// Používať ho smie iba prihlásený rodič.
//
// Tajomstvo: ANTHROPIC_API_KEY (Supabase → Edge Functions → Secrets).
// Nasadenie: supabase functions deploy asistent
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Poistky proti príliš dlhým rozhovorom (a míňaniu peňazí).
const MAX_SPRAV = 80;
const MAX_BAJTOV = 6_000_000;

const SYSTEM = `Si Asistent v appke Stullers Studio, pracovnom nástroji grafika Petra Štullera (Stullers Creative). Peter ti po slovensky píše alebo diktuje, čo z čoho má vzniknúť, a ty to pripravíš v appke. Rozhovor je živý: Peter sa pýta, dolaďuje („pomalšie“, „pozadie ružové“, „návrh menší a vyššie“) a ty upravíš a pripravíš znova.

Čo appka vie (ty ju ovládaš nástrojmi):
- Animácia z SVG alebo PSD: každá vrstva sa hýbe zvlášť, výstup video. Formáty: ig = Instagram post 1280×1600, igs = Instagram story 1280×2275, desktop = 3840×2400. Pohyby vrstiev: none (bez pohybu), fade (prelínanie), up (zdola), down (zhora), left (zľava), right (sprava), zoom (zväčšenie), pulse (pulzovanie). Dĺžka 2 až 15 s, nábeh vrstvy 0,2 až 3 s, odstup medzi vrstvami 0 až 1,5 s. Predvolené: 4 s, nábeh 0,8 s, odstup 0,25 s, biele pozadie.
- Mockup: návrh (najlepšie PNG s priehľadným pozadím) položený na fotku (tričko, plagát, stena). Poloha x, y v percentách stredu fotky, veľkosť v percentách šírky (5 až 150), rotácia v stupňoch, násobenie (multiply) nechá prejsť záhyby látky.
- Separácie na sieťotlač: obrázok rozdelí na farby (auto 1 až 8 farieb, alebo Petrove Pantone farby), filmy s registračnými krížikmi, voliteľne biela podtlač pre tmavý textil.
- Rátanie hodín na projektoch (názov projektu + podnázov úlohy), Pantone zoznam, štandardy tlače v EÚ.

Ako pracuješ:
- Súbory Peter prikladá v rozhovore, majú čísla (súbor č. 1, 2, …). Pri obrázkoch vidíš aj náhľad, podľa neho rozlíš fotku a návrh. Na SVG a PSD náhľad nemáš, ber ich podľa názvu.
- Keď je jasné, čo chce, rovno to priprav nástrojom a stručne povedz, čo si nastavil. Keď chýba niečo podstatné (ktorý súbor, aký formát pri videu), opýtaj sa jednou krátkou otázkou.
- Ty nič nesťahuješ ani neexportuješ. Pripravíš to v appke a Peter skontroluje náhľad a stiahne. Povedz mu, ktoré tlačidlo stlačiť.
- Pri tlači a farbách raď ako skúsený tlačiar, opieraj sa o tlac_standardy. Pantone farebné hodnoty nevymýšľaj, hex zapíš iba ten, ktorý povie Peter.
- Odpovedaj krátko a po slovensky, ako v rozhovore: jedna až tri vety, bez emoji, bez nadpisov a zoznamov. Odpovede sa môžu čítať nahlas.`;

const subor = (popis: string) => ({ type: "integer", description: popis });

// Nástroje = funkcie, ktoré Claude smie zavolať. Vykonáva ich prehliadač (lib/agent.ts, funkcia runTool).
const TOOLS: Anthropic.Tool[] = [
  { name: "subory", description: "Zoznam súborov priložených v tomto rozhovore (číslo, názov, typ svg/psd/obrazok, veľkosť).", input_schema: { type: "object", properties: {} } },
  {
    name: "priprav_animaciu",
    description: "Pripraví animáciu zo SVG alebo PSD v sekcii Animácia (otvorí ju a nastaví). Zavolaj znova s novými hodnotami pri každej úprave.",
    input_schema: {
      type: "object",
      properties: {
        zdroj: { type: "string", enum: ["svg", "psd"] },
        subor: subor("číslo priloženého SVG alebo PSD"),
        format: { type: "string", enum: ["ig", "igs", "desktop"] },
        dlzka_s: { type: "number", description: "2 až 15" },
        nabeh_s: { type: "number", description: "0,2 až 3" },
        odstup_s: { type: "number", description: "0 až 1,5" },
        pozadie: { type: "string", description: "farba #rrggbb" },
        vyplnit: { type: "boolean", description: "true = vyplniť celý formát (oreže), false = zmestiť celé" },
        pohyb: { type: "string", enum: ["none", "fade", "up", "down", "left", "right", "zoom", "pulse"], description: "pohyb pre všetky vrstvy" },
      },
      required: ["zdroj", "subor"],
    },
  },
  {
    name: "priprav_mockup",
    description: "Pripraví mockup v sekcii Mockupy: návrh na fotke. Pri úprave pošli iba to, čo sa mení (súbory netreba znova).",
    input_schema: {
      type: "object",
      properties: {
        fotka: subor("číslo priloženej fotky (pozadie)"),
        navrh: subor("číslo priloženého návrhu"),
        format: { type: "string", enum: ["ig", "igs", "desktop"] },
        x: { type: "number", description: "stred návrhu zľava, 0 až 100 %" },
        y: { type: "number", description: "stred návrhu zhora, 0 až 100 %" },
        velkost: { type: "number", description: "šírka návrhu v % šírky, 5 až 150" },
        rotacia: { type: "number", description: "stupne, -180 až 180" },
        nasobenie: { type: "boolean", description: "multiply, prejdú záhyby látky" },
        krytie: { type: "number", description: "10 až 100 %" },
      },
    },
  },
  {
    name: "priprav_separacie",
    description: "Pripraví separácie farieb na sieťotlač v sekcii Príprava do tlače. Peter potom stlačí tlačidlo na rozdelenie a stiahne filmy.",
    input_schema: {
      type: "object",
      properties: {
        subor: subor("číslo priloženého obrázka (PNG alebo JPG)"),
        rezim: { type: "string", enum: ["auto", "pantone"], description: "auto = nájde farby sám, pantone = Petrove Pantone farby" },
        pocet_farieb: { type: "integer", description: "1 až 8, pri auto" },
        podtlac: { type: "boolean", description: "biela podtlač pre tmavý textil" },
        farba_podkladu: { type: "string", description: "farba papiera alebo textilu #rrggbb" },
      },
      required: ["subor"],
    },
  },
  { name: "hodiny_prehlad", description: "Rátanie hodín: čo práve beží, otvorené úlohy s časom, súčty na projektoch a čas po dňoch za posledné 2 týždne.", input_schema: { type: "object", properties: {} } },
  {
    name: "hodiny_spusti",
    description: "Pustí stopky na úlohe (projekt + podnázov). Ak taká otvorená úloha nie je, vytvorí ju. Ostatné stopky dá na pauzu.",
    input_schema: { type: "object", properties: { nazov: { type: "string", description: "projekt, napr. Divotraily" }, podnazov: { type: "string", description: "úloha, napr. logo" } }, required: ["nazov"] },
  },
  { name: "hodiny_pauza", description: "Dá bežiace stopky na pauzu.", input_schema: { type: "object", properties: {} } },
  {
    name: "hodiny_ukonci",
    description: "Ukončí úlohu (zastaví a presunie medzi ukončené).",
    input_schema: { type: "object", properties: { nazov: { type: "string" }, podnazov: { type: "string" } }, required: ["nazov"] },
  },
  {
    name: "hodiny_pridaj_cas",
    description: "Dopíše odpracovaný čas, keď Peter zabudol pustiť stopky.",
    input_schema: {
      type: "object",
      properties: {
        nazov: { type: "string" }, podnazov: { type: "string" },
        minuty: { type: "integer", description: "1 až 960" },
        datum: { type: "string", description: "RRRR-MM-DD, ak to nebolo dnes" },
      },
      required: ["nazov", "minuty"],
    },
  },
  { name: "pantone_zoznam", description: "Petrove Pantone farby (kód, farba na obrazovke, poznámka).", input_schema: { type: "object", properties: {} } },
  {
    name: "pantone_pridaj",
    description: "Pridá Pantone farbu do Petrovho zoznamu. Hex iba ten, ktorý Peter povedal.",
    input_schema: { type: "object", properties: { kod: { type: "string", description: "napr. 7621 C" }, hex: { type: "string", description: "#rrggbb" }, poznamka: { type: "string" } }, required: ["kod", "hex"] },
  },
  { name: "tlac_standardy", description: "Kontrolný zoznam štandardov tlače v EÚ (sieťotlač, ofset, DTF).", input_schema: { type: "object", properties: {} } },
  {
    name: "otvor_sekciu",
    description: "Otvorí sekciu appky a posunie na ňu.",
    input_schema: { type: "object", properties: { sekcia: { type: "string", enum: ["hodiny", "tlac", "pantone", "animacia-svg", "animacia-psd", "mockupy", "web", "eshop", "ponuky"] } }, required: ["sekcia"] },
  },
];

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Len POST" }, 405);

  const raw = await req.text();
  if (raw.length > MAX_BAJTOV) return json({ error: "Rozhovor je príliš dlhý, začni nový." }, 413);
  let body: { messages?: Anthropic.Beta.BetaMessageParam[] };
  try { body = JSON.parse(raw); } catch { return json({ error: "Zlý požiadavok" }, 400); }
  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (!messages.length || messages.length > MAX_SPRAV || messages[0].role !== "user") return json({ error: "Rozhovor je príliš dlhý, začni nový." }, 400);
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return json({ error: "chyba_kluc" }, 500);

  // Iba prihlásený rodič (rola sa číta z databázy, nie z appky).
  const auth = req.headers.get("Authorization") ?? "";
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: who } = await db.auth.getUser(auth.replace("Bearer ", ""));
  if (!who.user) return json({ error: "Nie si prihlásený." }, 401);
  const { data: parent } = await db.rpc("is_parent");
  if (parent !== true) return json({ error: "len_rodicia" }, 403);

  const dnes = new Date().toLocaleDateString("sk-SK", { timeZone: "Europe/Bratislava", weekday: "long", day: "numeric", month: "numeric", year: "numeric" });

  try {
    // Jedno kolo agentovej slučky. Ďalšie kolo pošle prehliadač, keď vykoná nástroje.
    const msg = await new Anthropic().beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: SYSTEM + `\n\nDnes je ${dnes}.`,
      tools: TOOLS,
      messages,
    } as never) as unknown as Anthropic.Beta.BetaMessage;

    if (msg.stop_reason === "refusal") return json({ error: "odmietnute" }, 422);
    return json({ content: msg.content, stop_reason: msg.stop_reason });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: "Príliš veľa požiadaviek, skús o chvíľu." }, 429);
    if (e instanceof Anthropic.AuthenticationError) return json({ error: "chyba_kluc" }, 500);
    if (e instanceof Anthropic.BadRequestError) return json({ error: "Rozhovor sa zamotal, začni nový (↺)." }, 400);
    if (e instanceof Anthropic.APIError) return json({ error: "AI zlyhala (" + e.status + ")" }, 502);
    return json({ error: "AI zlyhala" }, 502);
  }
});
