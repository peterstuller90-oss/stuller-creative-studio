export type Audience = 'parent' | 'child' | 'other'

export interface HubApp {
  id: string
  name: string
  description: string
  /** Built into the hub (opens at #/<id>). */
  module?: boolean
  /** Existing standalone app copied into public/apps/<id>/, shown inside the hub until it is rebuilt as a module. */
  frame?: string
  /** Opens without logging in (#/<id> and a button on the login screen). */
  public?: boolean
  /** Opens an outside page (for example a Claude artifact) in a new tab. */
  link?: string
  /** Tile blinks to draw attention. */
  highlight?: boolean
  /** Who sees the tile. */
  audience: Audience[]
}

export const APPS: HubApp[] = [
  { id: 'home', name: 'Stullers Home', description: 'Rodinné úlohy, body a levely', module: true, audience: ['parent', 'child'] },
  { id: 'ponuky', name: 'Ponuky', description: 'Cenové ponuky a zmluvy', module: true, audience: ['parent'] },
  { id: 'stullers-studio', name: 'Stullers Studio', description: 'Príprava do tlače, Pantone, animácie, mockupy, rátanie hodín', module: true, audience: ['parent'] },
  { id: 'handrbolka', name: 'Handrbolka Studio', description: 'Posty, plagáty a intro videá', frame: 'apps/handrbolka/', audience: ['parent', 'other'] },
  { id: 'atelier', name: 'Atelier Studio', description: 'Grafika pre Atelier Handrbolka', frame: 'apps/atelier/', audience: ['parent', 'other'] },
  { id: 'social', name: 'Stullers Social', description: 'Stories, carousel a mockupy z ilustrácie', frame: 'apps/social/', audience: ['parent'] },
  { id: 'ucitel', name: 'Slovina', description: 'Diktáty zo slovenčiny pre Ota: levely, kalendár, týždenná výzva (bez prihlásenia)', frame: 'apps/ucitel/', public: true, audience: ['parent', 'child', 'other'] },
  { id: 'matika', name: 'Matika', description: 'Sčítanie, odčítanie, násobilka a delenie pre Ota (bez prihlásenia)', frame: 'apps/matika/', public: true, audience: ['parent', 'child', 'other'] },
  { id: 'anglina', name: 'Anglina', description: 'Anglické slovíčka pre Ota: témy, úrovne, kalendár, odmeny (bez prihlásenia)', frame: 'apps/anglina/', public: true, audience: ['parent', 'child', 'other'] },
  { id: 'roker', name: 'Roker dizajnér', description: 'Oto si s Claudom navrhuje svoju kockatú postavičku', link: 'https://claude.ai/artifact/LfL22jnfASPhP2h6HZUHhD', highlight: true, public: true, audience: ['parent', 'child'] },
  { id: 'hudy', name: 'Hudy Packaging', description: 'Generátor obalov', frame: 'apps/hudy/', audience: ['parent'] },
  { id: 'tlaciaren', name: 'Tlačiareň', description: 'Epson L3270 doma na Wi-Fi: tlač, sken, kópia, oprava pásikov', frame: 'apps/tlaciaren/', audience: ['parent', 'child'] },
  // Otvára sa ako samostatná stránka (nie v rámci hubu), aby Safari povolil mikrofón a appka išla na celú obrazovku a offline.
  { id: 'vj', name: 'VJ Engine', description: 'Audio-reaktívne vizuály: MP4 + SVG, decky A/B s faderom, živý mikrofón (bez prihlásenia)', link: `${import.meta.env.BASE_URL}apps/vj/`, public: true, audience: ['parent'] },
  { id: 'vj-player', name: 'VJ Player', description: 'Jednoduchý prehrávač videí na projekciu: galéria, playlist, ovládanie z iPhonu, iPadu aj MacBooku', link: `${import.meta.env.BASE_URL}apps/vj-player/`, public: true, audience: ['parent'] },
]
