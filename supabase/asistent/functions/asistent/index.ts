// Stullers Asistent: AI agent pre všetky appky v Stullers Creative Studio.
//
// Ako agent funguje (to je celé tajomstvo):
//   1. Claudovi pošleme správu + zoznam NÁSTROJOV, ktoré smie použiť.
//   2. Claude odpovie buď textom (hotovo), alebo žiadosťou „zavolaj nástroj X s týmito údajmi“.
//   3. My nástroj spustíme (dotaz do Supabase), výsledok mu vrátime a ideme znova na bod 2.
//   Tejto slučke sa hovorí agentová slučka. Claude sám rozhoduje, ktorý nástroj a kedy.
//
// Čo agent vie (nástroje):
//   Stullers Home   – pozrie rodinu a úlohy, pridelí úlohu, vytvorí vlastnú úlohu
//   Ponuky          – pozrie cenové ponuky a cenník (iba čítanie)
//   Slovina, Matika, Anglina – pozrie, ako sa Otovi a Dite darí (iba čítanie)
//   Grafické appky (Stullers Studio, Handrbolka, Atelier, Social, Hudy) bežia v prehliadači, tam agent napíše texty
//   a ponúkne tlačidlo na otvorenie appky.
//
// Bezpečnosť: každý nástroj beží s prihlásením toho, kto píše (jeho JWT), nie s admin kľúčom.
// Agent teda nesmie nič, čo nesmie človek sám: prideľovať vie iba rodič (is_parent() v databáze),
// ponuky vidí iba admin ponúk (RLS). Schvaľovať, mazať a meniť body nevie, lebo na to nemá nástroj.
//
// Tajomstvo: ANTHROPIC_API_KEY (Supabase → Edge Functions → Secrets), rovnaké ako pre atelier-navrh.
// Nasadenie: supabase functions deploy asistent
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Poistka: agent smie urobiť najviac toľko kôl, potom sa zastaví (aby sa nezacyklil a nemíňal peniaze).
const MAX_KROKOV = 10;

// Appky v hube (rovnaké id ako v src/apps.ts). Agent ich vie ponúknuť na otvorenie.
const APPKY = [
  { id: "home", nazov: "Stullers Home", co: "rodinné úlohy, body a levely" },
  { id: "ponuky", nazov: "Ponuky", co: "cenové ponuky a zmluvy" },
  { id: "stullers-studio", nazov: "Stullers Studio", co: "príprava do tlače, Pantone, animácie, mockupy, rátanie hodín" },
  { id: "handrbolka", nazov: "Handrbolka Studio", co: "posty, plagáty a intro videá" },
  { id: "atelier", nazov: "Atelier Studio", co: "grafika pre Atelier Handrbolka" },
  { id: "social", nazov: "Stullers Social", co: "stories, carousel a mockupy z ilustrácie" },
  { id: "hudy", nazov: "Hudy Packaging", co: "generátor obalov" },
  { id: "ucitel", nazov: "Slovina", co: "diktáty zo slovenčiny" },
  { id: "matika", nazov: "Matika", co: "sčítanie, odčítanie, násobilka a delenie" },
  { id: "anglina", nazov: "Anglina", co: "anglické slovíčka" },
];

const SYSTEM = `Si Stullers Asistent v rodinnom Stullers Creative Studio (rodina Štullerovcov: rodičia Viki a Peto, deti Oto a Dita). Píšu ti po slovensky. Pomáhaš so všetkými appkami v Studiu:
${APPKY.map((a) => `- ${a.nazov} (${a.id}): ${a.co}`).join("\n")}

Ako pracuješ:
- Údaje si vždy over nástrojmi, nikdy si nevymýšľaj mená, ID, čísla ani výsledky.
- Úlohy doma: ak je úloha v stálom zozname, prideľ ju cez pridel_ulohu, inak cez vytvor_vlastnu_ulohu (XP 1 až 100; ak XP nikto nepovie, zvoľ podľa náročnosti, bežne 2 až 10). Ak nevieš, koho alebo ktorú úlohu niekto myslí, nič neprideľuj a krátko sa spýtaj.
- Úlohy neschvaľuješ, nemažeš a body nemeníš. Ponuky iba čítaš, nové robí človek v appke Ponuky.
- Pri učení (Slovina, Matika, Anglina) zhrň, čo dieťa cvičilo, ako mu to šlo a kde robí chyby. Buď povzbudivý.
- Grafické appky ovládať nevieš, ale vieš navrhnúť texty (nadpis, podnadpis, popis k postu) a ponúknuť ich otvorenie cez otvor_appku.
- Keď sa hodí niektorá appka, zavolaj otvor_appku, človek dostane tlačidlo.
- Odpovedaj stručne, po slovensky, bez emoji a bez nadpisov. Na konci povedz, čo si urobil.`;

const prazdne = { type: "object" as const, properties: {}, additionalProperties: false };

// Nástroje = funkcie, ktoré Claude smie zavolať. Popis je dôležitý: podľa neho sa Claude rozhoduje.
const TOOLS: Anthropic.Tool[] = [
  // ── Stullers Home ──
  { name: "zoznam_rodiny", description: "Stullers Home: členovia rodiny (id, meno, rola parent/child, body XP).", input_schema: prazdne },
  { name: "zoznam_uloh", description: "Stullers Home: stály zoznam domácich úloh (id, číslo, názov, XP).", input_schema: prazdne },
  {
    name: "otvorene_ulohy",
    description: "Stullers Home: úlohy, ktoré ešte nie sú hotové – kto ich má, názov a stav (available = treba urobiť, waiting_for_approval = čaká na schválenie, rejected = zamietnutá).",
    input_schema: prazdne,
  },
  {
    name: "pridel_ulohu",
    description: "Stullers Home: pridelí úlohu zo stáleho zoznamu jednému alebo viacerým členom. Kto ju už má otvorenú, toho preskočí. Smie iba rodič.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        task_id: { type: "string", description: "id úlohy zo zoznam_uloh" },
        user_ids: { type: "array", items: { type: "string" }, description: "id členov zo zoznam_rodiny" },
      },
      required: ["task_id", "user_ids"],
      additionalProperties: false,
    },
  },
  {
    name: "vytvor_vlastnu_ulohu",
    description: "Stullers Home: vytvorí jednorazovú úlohu, ktorá nie je v stálom zozname, a hneď ju pridelí. Smie iba rodič.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        nazov: { type: "string", description: "Krátky názov, 2 až 80 znakov, napr. 'Umyť okná v obývačke'" },
        xp: { type: "integer", description: "Body za úlohu, 1 až 100" },
        user_ids: { type: "array", items: { type: "string" }, description: "id členov zo zoznam_rodiny" },
      },
      required: ["nazov", "xp", "user_ids"],
      additionalProperties: false,
    },
  },
  // ── Ponuky ──
  {
    name: "ponuky_zoznam",
    description: "Ponuky: posledné cenové ponuky (číslo, stav koncept/odoslana/prijata/zamietnuta, klient, suma s DPH, dátum). Vidí ich iba admin ponúk.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { stav: { type: "string", enum: ["vsetky", "koncept", "odoslana", "prijata", "zamietnuta"] } },
      required: ["stav"],
      additionalProperties: false,
    },
  },
  { name: "ponuky_cennik", description: "Ponuky: cenník služieb (kategória, názov, jednotka, cena v eurách, poznámka).", input_schema: prazdne },
  // ── Učenie ──
  {
    name: "ucenie_vysledky",
    description: "Slovina, Matika alebo Anglina: výsledky cvičení za posledné dni (kto, kedy, koľko chýb, hviezdičky alebo XP).",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        appka: { type: "string", enum: ["slovina", "matika", "anglina"] },
        dni: { type: "integer", description: "Koľko dní dozadu, 1 až 60" },
      },
      required: ["appka", "dni"],
      additionalProperties: false,
    },
  },
  // ── Všetky appky ──
  {
    name: "otvor_appku",
    description: "Ukáže človeku tlačidlo na otvorenie appky v Studiu.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { id: { type: "string", enum: APPKY.map((a) => a.id) } },
      required: ["id"],
      additionalProperties: false,
    },
  },
];

const ZAPISUJE = new Set(["pridel_ulohu", "vytvor_vlastnu_ulohu"]);

// Tu sa nástroje naozaj vykonajú. Všetko ide cez databázu s prihlásením používateľa.
async function spustiNastroj(db: SupabaseClient, name: string, input: Record<string, unknown>, otvor: string[]): Promise<unknown> {
  const ok = <T>({ data, error }: { data: T; error: unknown }) => { if (error) throw error; return data; };
  switch (name) {
    case "zoznam_rodiny":
      return ok(await db.from("profile_stats").select("id, name, role, xp"));
    case "zoznam_uloh":
      return ok(await db.from("tasks").select("id, code, name, xp").eq("active", true).order("code"));
    case "otvorene_ulohy":
      return ok(await db.from("assignments")
        .select("status, created_at, profiles!assignments_user_id_fkey(name), tasks(name, xp)")
        .neq("status", "completed").order("created_at"));
    case "pridel_ulohu":
      return { pridelene: ok(await db.rpc("assign_task", { p_task: input.task_id, p_users: input.user_ids })) };
    case "vytvor_vlastnu_ulohu":
      return { task_id: ok(await db.rpc("create_custom_task", { p_name: input.nazov, p_xp: input.xp, p_users: input.user_ids })) };

    case "ponuky_zoznam": {
      let q = db.from("quotes").select("number, status, client_name, total, created_at, accepted_at").order("created_at", { ascending: false }).limit(30);
      if (input.stav && input.stav !== "vsetky") q = q.eq("status", input.stav);
      const rows = ok(await q) as unknown[];
      return rows.length ? rows : "Žiadne ponuky (alebo nemáš prístup do Ponúk).";
    }
    case "ponuky_cennik":
      return ok(await db.from("quote_price_items").select("category, name, unit, price, note").eq("active", true).order("sort"));

    case "ucenie_vysledky": {
      const dni = Math.min(60, Math.max(1, Number(input.dni) || 7));
      const od = new Date(Date.now() - dni * 86400000).toISOString();
      if (input.appka === "slovina") {
        const vysledky = ok(await db.from("diktat_results")
          .select("created_at, child, length, mode, words, mistakes, iy_mistakes, stars, reward_cents")
          .gte("created_at", od).order("created_at", { ascending: false }).limit(60));
        return { vysledky, poznamka: "mistakes = všetky chyby, iy_mistakes = chyby v i/y, stars 0 až 3, reward_cents = odmena v centoch" };
      }
      const table = input.appka === "matika" ? "matika_events" : "anglina_events";
      const rows = ok(await db.from(table).select("created_at, child, kind, data")
        .in("kind", ["done", "confirmed", "wish", "wish_done"])
        .gte("created_at", od).order("created_at", { ascending: false }).limit(60)) as { data: unknown }[];
      // Údaje cvičenia skrátime, nech agent nečíta zbytočne veľa.
      return rows.map((r) => ({ ...r, data: JSON.stringify(r.data).slice(0, 600) }));
    }

    case "otvor_appku": {
      const a = APPKY.find((x) => x.id === input.id);
      if (!a) throw new Error("Neznáma appka");
      if (!otvor.includes(a.id)) otvor.push(a.id);
      return `Človek uvidí tlačidlo „Otvoriť ${a.nazov}“.`;
    }
    default:
      throw new Error("Neznámy nástroj " + name);
  }
}

type Historia = { role: "user" | "assistant"; text: string }[];

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Len POST" }, 405);

  let body: { sprava?: string; historia?: Historia };
  try { body = await req.json(); } catch { return json({ error: "Zlý požiadavok" }, 400); }
  const sprava = String(body.sprava || "").trim().slice(0, 2000);
  if (!sprava) return json({ error: "Chýba správa" }, 400);
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return json({ error: "chyba_kluc" }, 500);

  // Databáza s prihlásením toho, kto píše. Bez prihlásenia agent nebeží.
  const auth = req.headers.get("Authorization") ?? "";
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: who } = await db.auth.getUser(auth.replace("Bearer ", ""));
  if (!who.user) return json({ error: "Nie si prihlásený." }, 401);
  const { data: ja } = await db.from("profiles").select("name, role").eq("id", who.user.id).maybeSingle();

  // Krátka história rozhovoru (iba text), aby agent rozumel „a ešte aj jemu“.
  const historia = (Array.isArray(body.historia) ? body.historia : []).slice(-10)
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.text === "string" && m.text.trim())
    .map((m) => ({ role: m.role, content: m.text.slice(0, 2000) }));
  while (historia.length && historia[0].role !== "user") historia.shift();

  const dnes = new Date().toLocaleDateString("sk-SK", { timeZone: "Europe/Bratislava", weekday: "long", day: "numeric", month: "numeric", year: "numeric" });
  const kto = ja ? `Píše ${ja.name} (${ja.role === "parent" ? "rodič" : "dieťa"}).` : `Píše ${who.user.email}.`;
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...historia,
    { role: "user", content: `${kto} Dnes je ${dnes}.\n\n${sprava}` },
  ];

  const client = new Anthropic();
  const kroky: string[] = []; // čo agent robil, appka to ukáže pod odpoveďou
  const otvor: string[] = []; // appky, na ktoré appka ukáže tlačidlo
  let zmenene = false;

  try {
    // ───── Agentová slučka ─────
    for (let krok = 0; krok < MAX_KROKOV; krok++) {
      const msg = await client.beta.messages.create({
        model: "claude-opus-5-5",
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: SYSTEM,
        tools: TOOLS,
        messages,
      } as never) as unknown as Anthropic.Beta.BetaMessage;

      if (msg.stop_reason === "refusal") return json({ error: "odmietnute" }, 422);

      // Claude odpovedal textom a nič ďalšie nechce: hotovo.
      if (msg.stop_reason !== "tool_use") {
        const odpoved = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n").trim();
        return json({ odpoved: odpoved || "Hotovo.", kroky, otvor, zmenene });
      }

      // Claude chce zavolať nástroje. Spustíme ich a výsledky mu vrátime naraz v jednej správe.
      messages.push({ role: "assistant", content: msg.content });
      const vysledky: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const b of msg.content) {
        if (b.type !== "tool_use") continue;
        kroky.push(b.name);
        try {
          const out = await spustiNastroj(db, b.name, b.input as Record<string, unknown>, otvor);
          if (ZAPISUJE.has(b.name)) zmenene = true;
          vysledky.push({ type: "tool_result", tool_use_id: b.id, content: typeof out === "string" ? out : JSON.stringify(out) });
        } catch (e) {
          // Chybu (napr. „Prideľovať môže iba rodič.“) vrátime Claudovi, nech ju vysvetlí človeku.
          const text = (e as { message?: string }).message ?? String(e);
          vysledky.push({ type: "tool_result", tool_use_id: b.id, content: "Chyba: " + text, is_error: true });
        }
      }
      messages.push({ role: "user", content: vysledky });
    }
    return json({ odpoved: "Zastavil som sa, lebo to trvalo príliš veľa krokov. Skús to napísať jednoduchšie.", kroky, otvor, zmenene });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: "Príliš veľa požiadaviek, skús o chvíľu." }, 429);
    if (e instanceof Anthropic.AuthenticationError) return json({ error: "chyba_kluc" }, 500);
    if (e instanceof Anthropic.APIError) return json({ error: "AI zlyhala (" + e.status + ")" }, 502);
    return json({ error: "AI zlyhala" }, 502);
  }
});
