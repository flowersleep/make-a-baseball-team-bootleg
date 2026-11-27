/* One family of single-colour line glyphs for the club screens the port added (analysis equipment, investments, the
   home city, club activities, reputation and job offers). Every glyph is drawn on a 24-unit grid with one stroke
   width in `currentColor`, so the cards read as one set in light and dark themes; the card supplies the border. */
import type { JSX } from 'preact';
import './content-cards.css';

const P = (d: string) => <path d={d} />;
const C = (cx: number, cy: number, r: number) => <circle cx={cx} cy={cy} r={r} />;
const R = (x: number, y: number, w: number, h: number, rx = 1.5) => <rect x={x} y={y} width={w} height={h} rx={rx} />;

const GLYPHS: Record<string, JSX.Element> = {
  // Analysis equipment
  tracker: <>{C(12, 12, 2)}{P('M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.6 4.6a10.5 10.5 0 0 0 0 14.8M19.4 4.6a10.5 10.5 0 0 1 0 14.8')}</>,
  bat: <>{P('M4 17l10.5-10.5a2.5 2.5 0 0 1 3.5 3.5L7.5 20.5z')}{P('M4 17l-1 4 4.5-.5')}{C(19.5, 4.5, 1.5)}</>,
  radar: <>{P('M12 20V12l6-6')}{P('M4 20a8 8 0 0 1 16 0M7.5 20a4.5 4.5 0 0 1 9 0')}{P('M3 20h18')}</>,
  camera: <>{R(3, 7, 18, 12, 2)}{C(12, 13, 3.5)}{P('M8 7l1.5-2.5h5L16 7')}</>,
  truck: <>{R(2.5, 7, 11, 9, 1)}{P('M13.5 10h4l3 3v3h-7')}{C(7, 17.5, 1.8)}{C(17, 17.5, 1.8)}</>,
  eye: <>{P('M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z')}{C(12, 12, 2.8)}</>,
  motion: <>{C(13, 4.5, 1.8)}{P('M10 21l2-6-3-3 2-5 4 3 3 1M12 15l4 2 1 4M9 12l-4 1')}</>,
  globe: <>{C(12, 12, 8.5)}{P('M3.5 12h17M12 3.5c2.6 2.5 2.6 14.5 0 17M12 3.5c-2.6 2.5-2.6 14.5 0 17')}</>,
  server: <>{R(4, 4, 16, 6, 1.5)}{R(4, 14, 16, 6, 1.5)}{P('M7.5 7h.01M7.5 17h.01M11 7h5M11 17h5')}</>,
  report: <>{P('M6 3h8l4 4v14H6z')}{P('M14 3v4h4M9 12h6M9 15.5h6M9 9h2')}</>,
  // GM backgrounds
  coin: <>{C(12, 12, 8.5)}{P('M14.5 9.2c-.6-.9-1.5-1.3-2.6-1.3-1.5 0-2.6.8-2.6 2s1 1.7 2.7 2.1 2.8 1 2.8 2.2-1.2 2-2.8 2-2.3-.5-2.9-1.4M12 6.3v1.6M12 16.2v1.5')}</>,
  chart: <>{P('M4 20V4M4 20h16')}{P('M7 16l4-5 3 3 5-7')}</>,
  crown: <>{P('M4 18h16M4.5 15.5L3 7l5 4 4-6 4 6 5-4-1.5 8.5z')}</>,
  person: <>{C(12, 7.5, 3.5)}{P('M5 20.5a7 7 0 0 1 14 0')}</>,
  // Investments
  plane: <>{P('M3 13l18-7-5 14-4-5-5 2z')}{P('M12 15l9-9')}</>,
  bus: <>{R(4, 4, 16, 13, 2)}{P('M4 11h16M8 17v2.5M16 17v2.5')}{C(8, 14, .6)}{C(16, 14, .6)}</>,
  sun: <>{C(12, 12, 4)}{P('M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8')}</>,
  tent: <>{P('M3 20L12 4l9 16zM12 4v16M9 20l3-6 3 6')}</>,
  binoculars: <>{C(7, 15, 3.5)}{C(17, 15, 3.5)}{P('M10.5 15h3M5 11.5L7 5h3l.5 6M19 11.5L17 5h-3l-.5 6')}</>,
  handshake: <>{P('M3 12l4-4 4 2 2-2 4 1 4 3M7 8v6l5 4 2-1 4-3M10 15l2 1.5M12.5 13.5l2 1.5')}</>,
  medical: <>{R(4, 4, 16, 16, 3)}{P('M12 8v8M8 12h8')}</>,
  play: <>{R(3, 5, 18, 14, 2)}{P('M10 9l5 3-5 3z')}</>,
  shield: <>{P('M12 3l7.5 3v5.5c0 4.5-3.2 8-7.5 9.5-4.3-1.5-7.5-5-7.5-9.5V6z')}{P('M9 12l2 2 4-4')}</>,
  pie: <>{P('M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12z')}{P('M14.5 3.8A8.5 8.5 0 0 1 20.2 9.5h-5.7z')}</>,
  mic: <>{R(9, 3, 6, 11, 3)}{P('M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7')}</>,
  shirt: <>{P('M8 3.5L3.5 6.5l2 4L7 9.5V20h10V9.5l1.5 1 2-4L16 3.5c-.5 1.8-2 3-4 3s-3.5-1.2-4-3z')}</>,
  music: <>{P('M9 18V5l11-2v13')}{C(6.5, 18, 2.5)}{C(17.5, 16, 2.5)}</>,
  ticket: <>{P('M3 8V6h18v2a2.5 2.5 0 0 0 0 5v2H3v-2a2.5 2.5 0 0 0 0-5zM14 6v11')}</>,
  cart: <>{P('M3 4h2.5l2.3 11h10.4L20.5 7H7')}{C(9, 19, 1.4)}{C(17, 19, 1.4)}</>,
  gamepad: <>{P('M7 8h10a4 4 0 0 1 3.9 4.8l-.8 3.7a2 2 0 0 1-3.4 1L14.5 15h-5l-2.2 2.5a2 2 0 0 1-3.4-1l-.8-3.7A4 4 0 0 1 7 8z')}{P('M8 11v3M6.5 12.5h3M15.5 12h.01M17.5 13.5h.01')}</>,
  patch: <>{C(12, 12, 8)}{C(12, 12, 4.5)}{P('M12 9.5v5M9.5 12h5')}</>,
  field: <>{P('M12 3.5l8.5 8.5-8.5 8.5-8.5-8.5z')}{P('M12 8l4 4-4 4-4-4z')}</>,
  school: <>{P('M3 9l9-5 9 5-9 5z')}{P('M7 11.5v4.5c2.5 2 7.5 2 10 0v-4.5M21 9v6')}</>,
  flagTour: <>{P('M5 21V4M5 4h11l-2 3.5 2 3.5H5')}</>,
  // Home city
  plaza: <>{P('M4 20h16M6 20V10M18 20V10M3 10l9-6 9 6z')}{P('M10 20v-5h4v5')}</>,
  mall: <>{P('M4 9l1.5-5h13L20 9M4 9h16v11H4z')}{P('M9 20v-5h6v5M4 9a2.6 2.6 0 0 0 5.3 0 2.6 2.6 0 0 0 5.4 0 2.6 2.6 0 0 0 5.3 0')}</>,
  train: <>{R(5, 3, 14, 14, 3)}{P('M5 10h14M8 21l2-4M16 21l-2-4')}{C(9, 13.5, .6)}{C(15, 13.5, .6)}</>,
  shuttle: <>{R(3, 6, 18, 10, 2)}{P('M3 11h18')}{C(7.5, 17.5, 1.6)}{C(16.5, 17.5, 1.6)}</>,
  home: <>{P('M3.5 11L12 4l8.5 7M6 9.5V20h12V9.5')}{P('M10 20v-5h4v5')}</>,
  ballpark: <>{P('M12 20L3.5 11.5a12 12 0 0 1 17 0z')}{P('M12 20l-4-4 4-4 4 4z')}</>,
  bed: <>{P('M3 18V6M3 13h18v5M21 18v-3')}{C(7, 10, 1.6)}{P('M10 13V9h7a4 4 0 0 1 4 4')}</>,
  flag: <>{P('M5 21V4M5 4c4-2 6 2 10 0v8c-4 2-6-2-10 0')}</>,
  office: <>{R(5, 3, 14, 18, 1)}{P('M9 7h.01M12 7h.01M15 7h.01M9 11h.01M12 11h.01M15 11h.01M9 15h.01M15 15h.01M11 21v-4h2v4')}</>,
  wave: <>{P('M3 9c3-2 6 2 9 0s6-2 9 0M3 14c3-2 6 2 9 0s6-2 9 0M3 19c3-2 6 2 9 0s6-2 9 0')}</>,
  tree: <>{C(12, 9, 5.5)}{P('M12 14.5V21M9 21h6')}</>,
  // Club activities, museum, job offers
  clipboard: <>{R(5, 4, 14, 17, 2)}{P('M9 4V3h6v1M9 10h6M9 14h6M9 18h3')}</>,
  calendar: <>{R(3.5, 5, 17, 15, 2)}{P('M3.5 10h17M8 3v4M16 3v4')}</>,
  trophy: <>{P('M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5a3.5 3.5 0 0 0 4 4M16 6h3.5a3.5 3.5 0 0 1-4 4M12 13v4M8.5 20h7l-1-3h-5z')}</>,
  ball: <>{C(12, 12, 8.5)}{P('M7 4.8c1.8 2.1 1.8 12.3 0 14.4M17 4.8c-1.8 2.1-1.8 12.3 0 14.4')}</>,
  glove: <>{P('M7 20v-7L4.5 9.5a1.6 1.6 0 0 1 2.6-1.8L9 10V5a1.5 1.5 0 0 1 3 0v4.5V4a1.5 1.5 0 0 1 3 0v5.5V6a1.5 1.5 0 0 1 3 0v9a5 5 0 0 1-5 5z')}</>,
  helmet: <>{P('M4 15a8 8 0 0 1 16 0v1H4zM14 16h7.5')}{P('M10 8.5a5 5 0 0 1 5 0')}</>,
  number: <>{P('M8 3.5L3.5 6.5l2 4L7 9.5V20h10V9.5l1.5 1 2-4L16 3.5')}{P('M10 12.5h4M11 10.5l-1 6M14 10.5l-1 6')}</>,
  film: <>{R(3, 5, 18, 14, 1.5)}{P('M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4')}</>,
  people: <>{C(9, 8, 3)}{C(17, 9, 2.4)}{P('M3.5 20a5.5 5.5 0 0 1 11 0M14.5 15a4.5 4.5 0 0 1 6 4.5')}</>,
  briefcase: <>{R(3, 7, 18, 13, 2)}{P('M9 7V5h6v2M3 12.5h18M11 12.5v2h2v-2')}</>,
  dot: <>{C(12, 12, 4)}</>,
};

export type GlyphName = keyof typeof GLYPHS;

/** A line glyph in a ring: decorative (the card's heading names the item). */
export function MonoGlyph({ name, label }: { name: string; label?: string }) {
  return (
    <span class="mono-glyph" aria-hidden={label ? undefined : 'true'} role={label ? 'img' : undefined} aria-label={label}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        {GLYPHS[name] ?? GLYPHS.dot}
      </svg>
    </span>
  );
}

export const EQUIPMENT_GLYPH: Record<string, GlyphName> = {
  portableTracker: 'tracker', batSensor: 'bat', parkRadar: 'radar', highSpeedCam: 'camera', showcaseKit: 'truck',
  opticalTracking: 'eye', motionCapture: 'motion', globalFeed: 'globe', platform: 'server', report: 'report',
};
export const INVESTMENT_GLYPH: Record<string, GlyphName> = {
  clubJet: 'plane', clubBuses: 'bus', solarRoof: 'sun', trainingSite: 'tent', overseasReports: 'binoculars', agencyNetwork: 'handshake',
  medicalPartner: 'medical', amateurLeague: 'play', injuryCover: 'shield', rainCover: 'shield', propertyCover: 'shield', plazaStake: 'pie',
  indieClub: 'pie', sisterClub: 'pie', mediaStudio: 'mic', jerseyDrop: 'shirt', concert: 'music', seasonPackage: 'ticket', onlineStore: 'cart',
  esportsTeam: 'gamepad', patchSponsor: 'patch', youthField: 'field', schoolProgram: 'school', stadiumTour: 'flagTour',
};
export const CITY_GLYPH: Record<string, GlyphName> = {
  plaza: 'plaza', mall: 'mall', station: 'train', shuttle: 'shuttle', housing: 'home', youthTown: 'ballpark', hotel: 'bed',
  festival: 'flag', office: 'office', river: 'wave', park: 'tree',
};
export const EXHIBIT_GLYPH: Record<string, GlyphName> = {
  firstTitle: 'trophy', noHitBall: 'ball', perfectGlove: 'glove', cycleBat: 'bat', walkOffHelmet: 'helmet', mvpTrophy: 'trophy', retired: 'number',
};
