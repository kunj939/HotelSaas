/** Line icons on a 24px grid. One weight everywhere, drawn in the colour of the text around them. */
const PATHS = {
  pos: 'M4 4h16v11H4zM9 20h6M12 15v5M8 8h4M8 11h8',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 20h2',
  menu: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 8h6M9 12h6',
  kitchen: 'M6 14h12v6H6zM6 14a4 4 0 0 1-.5-7.9 6.5 6.5 0 0 1 13 0A4 4 0 0 1 18 14',
  captain: 'M7 3h10v18H7zM10 17h4M10 7h4M10 10h4',
  stock: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  guests: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 0 1 0 6M18 14.5c1.9.9 3 2.9 3 5.5',
  chart: 'M4 20h16M7 16v-5M12 16V6M17 16v-8',
  web: 'M4 5h16v14H4zM4 9h16M7 7h.01M10 7h.01',
  outlets: 'M4 10l1.5-5h13L20 10M5 10v9h14v-9M4 10h16M10 19v-5h4v5',
  dining: 'M7 3v8M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3M7 11v10M17 3c-2 1.5-3 4-3 7v3h3zM17 13v8',
  fast: 'M4 11a8 6 0 0 1 16 0zM4 15h16M5 15v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2',
  cup: 'M5 8h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 9h1.5a2.5 2.5 0 0 1 0 5H16M9 5V3M12 5V3M4 21h13',
  cloud: 'M7 18a4 4 0 0 1-.6-7.95 6 6 0 0 1 11.4 1.2A3.5 3.5 0 0 1 17.5 18z',
  bread: 'M6 11a3.5 3.5 0 0 1 1-6.8h10a3.5 3.5 0 0 1 1 6.8V20H6zM10 9v2M14 9v2',
  court: 'M4 11h16M12 11v9M8 20h8M6 7a6 4 0 0 1 12 0',
  sweet: 'M12 4l8 8-8 8-8-8zM12 8.5l3.5 3.5-3.5 3.5L8.5 12z',
  truck: 'M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 16.5v.01',
  start: 'M6 4v17M6 5h11l-2.5 4L17 13H6',
  chat: 'M4 5h16v11H10l-4 4v-4H4z',
  phone: 'M6 4h3l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v3a2 2 0 0 1-2 2A14 14 0 0 1 4 6a2 2 0 0 1 2-2z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.5 4.5',
  play: 'M8 5l11 7-11 7z',
  pause: 'M8 5v14M16 5v14',
  replay: 'M5 5v5h5M5.5 10a7.5 7.5 0 1 1-1 4',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M18 6L6 18',
  bars: 'M4 7h16M4 12h16M4 17h16',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4',
  bellOff: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4M4 4l16 16',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className}`}><path d={PATHS[name]} /></svg>;
}
