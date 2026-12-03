/**
 * Line-art ikony v štýle Divotraily: mriežka 24 × 24, čiara 2,2, zaoblené konce a rohy, farba z textu.
 * Jedna komponenta, len cesty, nič sa nesťahuje.
 */

const PATHS = {
  projekt: 'M3.5 7.5V18a1.5 1.5 0 0 0 1.5 1.5h14a1.5 1.5 0 0 0 1.5-1.5V9a1.5 1.5 0 0 0-1.5-1.5h-7l-2-2.5H5A1.5 1.5 0 0 0 3.5 6.5z',
  plus: 'M12 5v14M5 12h14',
  hodiny: 'M12 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM12 9.5v4l2.5 1.5M10 2.5h4M18.5 6l1.5-1.5',
  tlac: 'M7 8.5V3.5h10v5M7 17H4.5v-6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2V17H17M7 14h10v6.5H7z',
  pantone: 'M4 4h6v16H6a2 2 0 0 1-2-2zM10 8.5l4.2-4.2 4.3 4.3-8.5 8.5M10 17.5h8.5a1.5 1.5 0 0 0 1.5-1.5v-4.5h-5M7 16.5h0',
  vektor: 'M4 20c3-9 7-14 16-16M4 20l2.5-.5M20 4l-.5 2.5M3 17.5h3v3H3zM18 3h3v3h-3zM9.5 9.5l5 5',
  vrstvy: 'M12 3.5l8.5 4.5-8.5 4.5L3.5 8zM3.5 12l8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5',
  tricko: 'M8.5 3.5L3.5 6.5l2 4 2-1V20.5h9V9.5l2 1 2-4-5-3c-.5 1.6-1.8 2.5-3.5 2.5s-3-.9-3.5-2.5z',
  web: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM3.5 12h17M12 3.5c2.4 2.3 3.5 5.2 3.5 8.5s-1.1 6.2-3.5 8.5c-2.4-2.3-3.5-5.2-3.5-8.5s1.1-6.2 3.5-8.5z',
  eshop: 'M3 4h2.5l2.2 10.5h10.6L20.5 7H6.5M9.5 19.5h0M17 19.5h0',
  ponuky: 'M6.5 3.5h7.5l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1.5-1.5zM14 3.5V8h4.5M8.5 12.5h7M8.5 16h5',
  rychly: 'M13 2.5L5 13.5h6l-1 8 8-11h-6z',
  podklady: 'M20 11.5l-7.8 7.8a5 5 0 0 1-7-7.1l7.9-7.9a3.3 3.3 0 0 1 4.7 4.7l-7.9 7.9a1.7 1.7 0 0 1-2.4-2.4l7.2-7.2',
  analyza: 'M11 3.5l1.9 5.1 5.1 1.9-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9zM18.5 15.5v5M16 18h5',
  nastroje: 'M4 6.5h9M17 6.5h3M4 12h3M11 12h9M4 17.5h11M19 17.5h1M15 4.5v4M9 10v4M17 15.5v4',
  vystupy: 'M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5M4.5 15.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3',
  play: 'M7.5 4.5v15l12-7.5z',
  pauza: 'M8 5v14M16 5v14',
  spat: 'M15 5l-7 7 7 7',
  dalej: 'M9 5l7 7-7 7',
  zavriet: 'M6 6l12 12M18 6L6 18',
  mic: 'M12 3.5a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0v-5a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3',
  mail: 'M3.5 6.5h17v11h-17zM3.5 6.5l8.5 6.5 8.5-6.5',
  kopia: 'M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4',
  obrazok: 'M4 5h16v14H4zM4 15.5l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.5h0',
  text: 'M6.5 3.5h7.5l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1.5-1.5zM8.5 12.5h7M8.5 16h7M8.5 9h3',
  video: 'M3.5 6h12v12h-12zM15.5 10l5-3v10l-5-3',
  archiv: 'M3.5 4.5h17v4h-17zM5 8.5v11h14v-11M10 12.5h4',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 24, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={`ss-ic ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
