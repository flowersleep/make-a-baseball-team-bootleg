/* How each campus building looks on the 3D map (club-content foundation): its own wall colour, roof, a feature that
   says what it is (columns on the museum, a barrel roof on the indoor hall, nets over the batting tunnels, a dish on
   the media centre, a helipad on the medical centre, buses in the depot …) and a pictogram badge, so the user can tell
   every building apart on the map without its label (the user's request). Data only; scene.ts draws it.

   Rules: no two buildings share a pictogram, no two buildings of one zone share a wall colour and a roof, and every
   badge is dark enough for its white pictogram (tests/club-content.test.ts checks all three). */

export type Roof = 'flat' | 'gable' | 'glass' | 'vault' | 'sawtooth' | 'open' | 'net';

export type Deco =
  | 'columns' // a portico and pediment on the front (museum)
  | 'dish' // a satellite dish and a mast (media centre)
  | 'cross' // a cross sign on the front (accent colour)
  | 'helipad'
  | 'poolTop' // an open pool with lanes on the top
  | 'umbrellas' // a deck with parasols (party deck)
  | 'playground' // a slide, a tower and a dome (kids zone)
  | 'awning' // a striped awning over the front
  | 'leds' // light strips and cooling units (data centre)
  | 'cameras' // a ring of cameras on the roof edge (motion lab)
  | 'clock' // a clock tower (academy)
  | 'flags' // flag poles in front
  | 'screen' // a video wall on the front
  | 'chimney' // a chimney with smoke (kitchen)
  | 'balconies' // floor lines and rails (dorm)
  | 'buses' // team buses in the bays (bus depot)
  | 'roofPool' // a rooftop pool and a sign (hotel)
  | 'bell' // a bell-cote on the gable (school)
  | 'glowBand' // a glowing band of windows (vision lab)
  | 'giantBall' // a big baseball on the roof (fan hall)
  | 'mounds' // pitching mounds under an open shed (bullpen)
  | 'field' // a practice strip in front (rehab group)
  | 'emblem' // the club's emblem high on the front (offices)
  | 'radar' // a small radar unit on the roof (pitching lab)
  | 'stripes' // two accent bands on the walls
  | 'bigWindows' // tall glass on the front (gym)
  | 'antenna'; // a slim mast (scout centre)

export type Glyph =
  | 'net' | 'bat' | 'zone' | 'mound' | 'runner' | 'glove' | 'people' | 'ball' | 'kid' | 'trophy' | 'heart' | 'mic' | 'bag'
  | 'flame' | 'cup' | 'key' | 'cross' | 'wave' | 'moon' | 'fork' | 'dumbbell' | 'figure' | 'eye' | 'server' | 'magnifier'
  | 'whistle' | 'book' | 'chat' | 'globe' | 'briefcase' | 'bus' | 'bed' | 'clipboard' | 'bandage';

export interface Signature {
  body: string;
  roof: Roof;
  roofColor?: string;
  /** Sign and trim colour (and the badge's, unless `badge` is set). */
  accent: string;
  /** Badge colour where the accent is too light for a white pictogram. */
  badge?: string;
  deco: Deco[];
  icon: Glyph | null;
  windows?: 'grid' | 'band' | 'tall' | 'none';
  /** Field variants (diamond look). */
  field?: 'defense' | 'youth' | 'amateur';
}

export const SIGNATURES: Record<string, Signature> = {
  // Stadium zone
  partyDeck: { body: '#B07A4E', roof: 'open', accent: '#E8553F', deco: ['umbrellas'], icon: 'flame', windows: 'none' },
  kidsZone: { body: '#F2C94C', roof: 'flat', accent: '#EB5E8C', badge: '#D6457A', deco: ['playground'], icon: 'kid', windows: 'none' },
  store: { body: '#F4F1EA', roof: 'flat', accent: '#C0392B', deco: ['awning', 'stripes'], icon: 'bag', windows: 'tall' },
  museum: { body: '#E8DCC0', roof: 'flat', roofColor: '#C9B98F', accent: '#B8892C', badge: '#9C7424', deco: ['columns'], icon: 'trophy', windows: 'none' },
  mediaCenter: { body: '#3D4652', roof: 'flat', accent: '#E74C3C', deco: ['dish', 'screen'], icon: 'mic', windows: 'band' },
  // Training zone
  indoor: { body: '#E9ECEF', roof: 'vault', roofColor: '#F7F8FA', accent: '#2E86C1', deco: [], icon: 'net', windows: 'band' },
  gym: { body: '#4A4E57', roof: 'flat', accent: '#F39C12', badge: '#CA6F1E', deco: ['bigWindows'], icon: 'dumbbell', windows: 'none' },
  rehab: { body: '#F5F7F6', roof: 'flat', accent: '#27AE60', badge: '#1E8449', deco: ['cross'], icon: 'bandage', windows: 'grid' },
  pitchLab: { body: '#24476B', roof: 'flat', accent: '#5DADE2', badge: '#2874A6', deco: ['radar', 'stripes'], icon: 'zone', windows: 'band' },
  hitLab: { body: '#8E5B3E', roof: 'net', roofColor: '#3C6E47', accent: '#F4D03F', badge: '#9A7D0A', deco: [], icon: 'bat', windows: 'none' },
  bullpenHall: { body: '#8C7A66', roof: 'open', roofColor: '#B6402F', accent: '#B6402F', deco: ['mounds'], icon: 'mound', windows: 'none' },
  defenseField: { body: '#6FAE58', roof: 'flat', accent: '#2C3E50', deco: [], icon: 'glove', field: 'defense' },
  runTrack: { body: '#B5543C', roof: 'flat', accent: '#E67E22', badge: '#C8661A', deco: [], icon: 'runner' },
  motionLab: { body: '#1F2329', roof: 'flat', accent: '#00C2A8', badge: '#00977F', deco: ['cameras'], icon: 'figure', windows: 'none' },
  aquaRehab: { body: '#D6EAF8', roof: 'flat', accent: '#2E86C1', badge: '#2874A6', deco: ['poolTop'], icon: 'wave', windows: 'none' },
  recovery: { body: '#C9C3E6', roof: 'gable', roofColor: '#6C5FA7', accent: '#6C5FA7', deco: [], icon: 'moon', windows: 'grid' },
  kitchen: { body: '#F0D9B5', roof: 'flat', accent: '#D35400', deco: ['chimney', 'awning'], icon: 'fork', windows: 'grid' },
  visionLab: { body: '#2C2541', roof: 'flat', accent: '#A569BD', deco: ['glowBand'], icon: 'eye', windows: 'none' },
  // Development zone
  dorm: { body: '#D9C7A7', roof: 'flat', accent: '#7F8C8D', badge: '#6C7A7B', deco: ['balconies'], icon: 'bed', windows: 'grid' },
  rehabSquad: { body: '#A9CCE3', roof: 'sawtooth', roofColor: '#7FB3D5', accent: '#1F618D', deco: ['field'], icon: 'clipboard', windows: 'band' },
  academy: { body: '#C0504D', roof: 'flat', accent: '#F5F5F5', deco: ['clock'], icon: 'book', windows: 'grid' },
  intlAcademy: { body: '#E5E8E8', roof: 'glass', accent: '#16A085', badge: '#138D75', deco: ['flags'], icon: 'globe', windows: 'band' },
  scoutCenter: { body: '#566573', roof: 'flat', accent: '#F1C40F', badge: '#A88A0A', deco: ['screen', 'antenna'], icon: 'magnifier', windows: 'none' },
  coachAcademy: { body: '#7DAA6E', roof: 'gable', roofColor: '#4A6741', accent: '#FFFFFF', badge: '#5B8A4E', deco: [], icon: 'whistle', windows: 'grid' },
  school: { body: '#F3E5C7', roof: 'gable', roofColor: '#A93226', accent: '#A93226', deco: ['bell'], icon: 'chat', windows: 'grid' },
  // Operations zone
  office: { body: '#7FA6C4', roof: 'flat', accent: '#1B4F72', deco: ['emblem', 'flags'], icon: 'briefcase', windows: 'grid' },
  dataCenter: { body: '#2F3B4C', roof: 'flat', accent: '#3FD0FF', badge: '#1F6F8B', deco: ['leds'], icon: 'server', windows: 'none' },
  medical: { body: '#FBFCFC', roof: 'flat', accent: '#D62C2C', deco: ['cross', 'helipad'], icon: 'cross', windows: 'grid' },
  busDepot: { body: '#B3B6B7', roof: 'sawtooth', roofColor: '#909497', accent: '#1F618D', deco: ['buses'], icon: 'bus', windows: 'none' },
  // Community zone
  hotel: { body: '#E8D6B3', roof: 'flat', accent: '#B9770E', deco: ['roofPool', 'balconies'], icon: 'key', windows: 'grid' },
  fanHall: { body: '#2874A6', roof: 'flat', accent: '#F4D03F', badge: '#CB4335', deco: ['giantBall', 'screen'], icon: 'heart', windows: 'none' },
  cafe: { body: '#A04000', roof: 'gable', roofColor: '#4E342E', accent: '#F5CBA7', badge: '#7B4A2E', deco: ['awning'], icon: 'cup', windows: 'tall' },
  youthField: { body: '#6FAE58', roof: 'flat', accent: '#F39C12', badge: '#C27C0E', deco: [], icon: 'ball', field: 'youth' },
  amateurField: { body: '#6FAE58', roof: 'flat', accent: '#2471A3', deco: [], icon: 'people', field: 'amateur' },
};
