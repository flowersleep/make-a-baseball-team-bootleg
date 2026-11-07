/* Club campus (club-content foundation). The facilities a club can place on its campus map, grouped by the part of
   the club they serve. Data only: nothing in the simulation reads it yet (CLUB-CONTENT-HANDOFF.md step C1).

   It must not contradict the game as it is (the user's rule):
   - The eleven facilities the game has (league/facilities.ts FACILITIES) keep their own levels, prices, upkeep, build
     times and effects. A building that stands for one names it in `legacy`, and its levels come from there
     (campus/legacy.ts), never from this file. The five ballpark improvements (premium seats, scoreboard, grass,
     shops, remodel) are parts of the ballpark itself (`attach: 'ballpark'`), drawn on it, not plots of their own.
   - New buildings add effects of the same kinds, and the sums stay under EFFECT_CAPS so a full campus cannot run away
     from what a full facility list gives today by more than the caps allow.
   - Construction keeps the game's rule: one work at a time (layout.ts `busy`), paid up front, ready from a season.
   - A history game builds a modern building only from its year (`from`), as facilities.ts does with FEATURE_FROM.

   New buildings' costs and upkeep are 만 원 (KBO) and game assumptions; another league scales them through its
   profile (facilities.ts facilitySpec already does this for the legacy ones). */
import { k } from '../../i18n/index';

export type CampusZone = 'stadium' | 'training' | 'development' | 'operations' | 'community';

/** Effect keys the simulation will read (C1). Values are the total at a level (not an increment), fractions unless the
    key says otherwise, as facilities.ts `pick` reads its arrays. */
export type EffectKey =
  | 'attendance' // demand (scoreboard, remodel)
  | 'premiumRevenue' // ticket revenue multiplier (premium seats)
  | 'merchRevenue'
  | 'concessionRevenue'
  | 'sponsorRevenue'
  | 'mediaReputation' // points
  | 'fanInterest' // the fans' interest (fans.ts), points of 0.01
  | 'growth.all'
  | 'growth.pitching'
  | 'growth.hitting'
  | 'growth.fielding'
  | 'growth.running'
  | 'growth.young' // 24 and under (the futures park)
  | 'growth.u23' // 23 and under (the dorm)
  | 'decline.veteran' // negative = slower decline
  | 'injury.chance'
  | 'injury.length'
  | 'fatigue.road'
  | 'newPitch.success' // percentage points
  | 'scouting.amateur'
  | 'scouting.foreign'
  | 'coachGrowth'
  | 'rookieAdapt'
  | 'analysts'; // data staff (absolute)

export type Effects = Partial<Record<EffectKey, number>>;

export interface BuildingLevel {
  cost: number;
  upkeep: number;
  /** Seasons until ready (1 = ready the next season). */
  build: number;
  effects: Effects;
}

export interface BuildingDef {
  id: string;
  zone: CampusZone;
  /** Footprint on the campus grid (cells); 0×0 for a part of the ballpark. */
  w: number;
  d: number;
  /** Height on the 3D map (cells, visual only). */
  h: number;
  /** Existing facility kind (state.ts FacilityKind). Its levels come from facilities.ts. */
  legacy?: string;
  /** Part of the ballpark: no plot, drawn on the park. */
  attach?: 'ballpark';
  /** Own levels (new buildings only; empty for a legacy one). */
  levels: BuildingLevel[];
  /** A history game builds it from this season. */
  from?: number;
  /** Needs the league to allow it, or the club to be independent (spending.ts `independence`). */
  needs?: 'internationalAcademy' | 'independent';
  /** How it is drawn on the map (iso/scene.ts). */
  look: 'ballpark' | 'hall' | 'block' | 'tower' | 'field' | 'diamond' | 'track' | 'pool' | 'house' | 'garage' | 'part';
  /** Working label; i18n keys come in C1. */
  label: string;
}

const L = (cost: number, upkeep: number, build: number, effects: Effects): BuildingLevel => ({ cost, upkeep, build, effects });

export const BUILDINGS: readonly BuildingDef[] = [
  // The ballpark and its parts (the game's ballpark facilities, levels from facilities.ts)
  { id: 'ballpark', zone: 'stadium', w: 5, d: 5, h: 2, look: 'ballpark', label: k('port.content.building.ballpark'), levels: [L(0, 0, 0, {})] },
  { id: 'premium', zone: 'stadium', w: 0, d: 0, h: 0, look: 'part', attach: 'ballpark', legacy: 'premium', label: k('league.facilities.premium.label.43af90a4'), levels: [] },
  { id: 'scoreboard', zone: 'stadium', w: 0, d: 0, h: 0, look: 'part', attach: 'ballpark', legacy: 'scoreboard', label: k('league.facilities.scoreboard.label.17c8dd33'), levels: [] },
  { id: 'turf', zone: 'stadium', w: 0, d: 0, h: 0, look: 'part', attach: 'ballpark', legacy: 'turf', label: k('league.facilities.turf.label.c4bd29a1'), levels: [] },
  { id: 'concessions', zone: 'stadium', w: 0, d: 0, h: 0, look: 'part', attach: 'ballpark', legacy: 'concessions', label: k('league.facilities.concessions.label.15adb391'), levels: [] },
  { id: 'remodel', zone: 'stadium', w: 0, d: 0, h: 0, look: 'part', attach: 'ballpark', legacy: 'remodel', label: k('league.facilities.text.ed38d1fe'), levels: [] },
  // New plots beside the park
  { id: 'partyDeck', zone: 'stadium', w: 2, d: 1, h: 0.6, look: 'block', label: k('port.content.building.partyDeck'), levels: [L(60_000, 3_000, 1, { attendance: 0.01, concessionRevenue: 0.05 })] },
  { id: 'kidsZone', zone: 'stadium', w: 1, d: 1, h: 0.5, look: 'block', label: k('port.content.building.kidsZone'), levels: [L(20_000, 1_000, 1, { attendance: 0.005, fanInterest: 1 })] },
  { id: 'store', zone: 'stadium', w: 1, d: 1, h: 0.8, look: 'block', label: k('port.content.building.store'), levels: [L(30_000, 2_000, 1, { merchRevenue: 0.06 })] },
  { id: 'museum', zone: 'stadium', w: 2, d: 1, h: 1.2, look: 'hall', label: k('port.content.building.museum'), levels: [L(40_000, 2_000, 1, { merchRevenue: 0.03 }), L(80_000, 3_000, 1, { merchRevenue: 0.05, attendance: 0.01 })] },
  { id: 'mediaCenter', zone: 'stadium', w: 1, d: 1, h: 1.6, look: 'tower', label: k('port.content.building.mediaCenter'), levels: [L(35_000, 3_000, 1, { mediaReputation: 4, sponsorRevenue: 0.03 })] },

  // Training (the game's indoor, gym and rehab keep their numbers)
  { id: 'indoor', zone: 'training', w: 2, d: 2, h: 1.4, look: 'hall', legacy: 'indoor', label: k('league.facilities.indoor.label.76426b1a'), levels: [] },
  { id: 'gym', zone: 'training', w: 1, d: 1, h: 1, look: 'block', legacy: 'gym', label: k('league.facilities.gym.label.c983b074'), levels: [] },
  { id: 'rehab', zone: 'training', w: 1, d: 1, h: 1, look: 'block', legacy: 'rehab', label: k('league.facilities.rehab.label.a8a841e9'), levels: [] },
  { id: 'pitchLab', zone: 'training', w: 1, d: 1, h: 1, look: 'block', from: 2015, label: k('port.content.building.pitchLab'), levels: [L(70_000, 6_000, 1, { 'growth.pitching': 0.03, 'newPitch.success': 8 })] },
  { id: 'hitLab', zone: 'training', w: 1, d: 1, h: 1, look: 'block', from: 2015, label: k('port.content.building.hitLab'), levels: [L(60_000, 5_000, 1, { 'growth.hitting': 0.03 })] },
  { id: 'bullpenHall', zone: 'training', w: 2, d: 1, h: 0.7, look: 'hall', label: k('port.content.building.bullpenHall'), levels: [L(50_000, 2_000, 1, { 'growth.pitching': 0.01, 'injury.chance': -0.02 })] },
  { id: 'defenseField', zone: 'training', w: 2, d: 2, h: 0, look: 'diamond', label: k('port.content.building.defenseField'), levels: [L(40_000, 2_000, 1, { 'growth.fielding': 0.03 })] },
  { id: 'runTrack', zone: 'training', w: 2, d: 1, h: 0, look: 'track', label: k('port.content.building.runTrack'), levels: [L(15_000, 500, 1, { 'growth.running': 0.03 })] },
  { id: 'motionLab', zone: 'training', w: 1, d: 1, h: 1.2, look: 'block', from: 2018, label: k('port.content.building.motionLab'), levels: [L(90_000, 8_000, 2, { 'injury.chance': -0.04, 'growth.pitching': 0.01 })] },
  { id: 'aquaRehab', zone: 'training', w: 1, d: 1, h: 0.6, look: 'pool', label: k('port.content.building.aquaRehab'), levels: [L(45_000, 2_500, 1, { 'injury.length': -0.04 })] },
  { id: 'recovery', zone: 'training', w: 1, d: 1, h: 0.8, look: 'block', label: k('port.content.building.recovery'), levels: [L(30_000, 2_000, 1, { 'fatigue.road': -0.05 })] },
  { id: 'kitchen', zone: 'training', w: 1, d: 1, h: 0.8, look: 'block', label: k('port.content.building.kitchen'), levels: [L(20_000, 3_000, 1, { 'decline.veteran': -0.03 })] },
  { id: 'visionLab', zone: 'training', w: 1, d: 1, h: 0.9, look: 'block', from: 2018, label: k('port.content.building.visionLab'), levels: [L(25_000, 2_000, 1, { 'growth.hitting': 0.01, 'growth.young': 0.01 })] },

  // Development (the farm's site; the futures park and the dorm keep their numbers)
  { id: 'futuresPark', zone: 'development', w: 4, d: 4, h: 1, look: 'ballpark', legacy: 'futuresPark', label: k('league.facilities.futuresPark.label.9d9d1b0a'), levels: [] },
  { id: 'dorm', zone: 'development', w: 1, d: 2, h: 2.2, look: 'tower', legacy: 'dorm', label: k('league.facilities.dorm.label.95192ef2'), levels: [] },
  { id: 'rehabSquad', zone: 'development', w: 2, d: 1, h: 0.7, look: 'hall', label: k('port.content.building.rehabSquad'), levels: [L(150_000, 6_000, 1, { 'injury.length': -0.03, 'growth.young': 0.01 })] },
  { id: 'academy', zone: 'development', w: 2, d: 2, h: 1, look: 'hall', label: k('port.content.building.academy'), levels: [L(120_000, 10_000, 2, { 'scouting.amateur': 0.05, fanInterest: 1 })] },
  { id: 'intlAcademy', zone: 'development', w: 2, d: 2, h: 1, look: 'hall', needs: 'internationalAcademy', label: k('port.content.building.intlAcademy'), levels: [L(200_000, 15_000, 2, { 'scouting.foreign': 0.15 })] },
  { id: 'scoutCenter', zone: 'development', w: 1, d: 1, h: 1, look: 'block', label: k('port.content.building.scoutCenter'), levels: [L(40_000, 4_000, 1, { 'scouting.amateur': 0.1 })] },
  { id: 'coachAcademy', zone: 'development', w: 1, d: 1, h: 1, look: 'block', label: k('port.content.building.coachAcademy'), levels: [L(30_000, 3_000, 1, { coachGrowth: 0.15 })] },
  { id: 'school', zone: 'development', w: 1, d: 1, h: 0.8, look: 'house', label: k('port.content.building.school'), levels: [L(15_000, 1_500, 1, { rookieAdapt: 0.1 })] },

  // Operations (the analytics facility becomes the data centre and keeps its numbers)
  { id: 'office', zone: 'operations', w: 2, d: 1, h: 2.4, look: 'tower', label: k('port.content.building.office'), levels: [L(0, 0, 0, {})] },
  { id: 'dataCenter', zone: 'operations', w: 1, d: 1, h: 1.4, look: 'block', legacy: 'analytics', label: k('league.facilities.analytics.label.7b5e307f'), levels: [] },
  { id: 'medical', zone: 'operations', w: 1, d: 1, h: 1.6, look: 'tower', label: k('port.content.building.medical'), levels: [L(80_000, 6_000, 1, { 'injury.length': -0.04 })] },
  { id: 'busDepot', zone: 'operations', w: 2, d: 1, h: 0.6, look: 'garage', label: k('port.content.building.busDepot'), levels: [L(12_000, 1_000, 1, { 'fatigue.road': -0.03 })] },

  // Community (beside the park; the city map itself is city/districts.ts)
  { id: 'hotel', zone: 'community', w: 2, d: 2, h: 3.2, look: 'tower', needs: 'independent', label: k('port.content.building.hotel'), levels: [L(400_000, 15_000, 2, { attendance: 0.01, concessionRevenue: 0.03 })] },
  { id: 'fanHall', zone: 'community', w: 1, d: 1, h: 0.9, look: 'hall', label: k('port.content.building.fanHall'), levels: [L(25_000, 1_500, 1, { fanInterest: 2, merchRevenue: 0.02 })] },
  { id: 'cafe', zone: 'community', w: 1, d: 1, h: 0.6, look: 'house', label: k('port.content.building.cafe'), levels: [L(8_000, 500, 1, { concessionRevenue: 0.01 })] },
  { id: 'youthField', zone: 'community', w: 2, d: 2, h: 0, look: 'diamond', label: k('port.content.building.youthField'), levels: [L(25_000, 1_000, 1, { fanInterest: 1 })] },
  { id: 'amateurField', zone: 'community', w: 2, d: 2, h: 0, look: 'diamond', label: k('port.content.building.amateurField'), levels: [L(30_000, 1_500, 1, { fanInterest: 1, concessionRevenue: 0.005 })] },
];

/** Neighbours that work better together (either order), when the footprints share an edge. Parts of the ballpark
    count as the ballpark. */
export interface Synergy {
  a: string;
  b: string;
  effects: Effects;
}

export const SYNERGIES: readonly Synergy[] = [
  { a: 'pitchLab', b: 'motionLab', effects: { 'newPitch.success': 4 } },
  { a: 'pitchLab', b: 'rehab', effects: { 'injury.length': -0.03 } },
  { a: 'rehab', b: 'aquaRehab', effects: { 'injury.length': -0.02 } },
  { a: 'rehab', b: 'medical', effects: { 'injury.length': -0.02 } },
  { a: 'gym', b: 'kitchen', effects: { 'decline.veteran': -0.02 } },
  { a: 'hitLab', b: 'visionLab', effects: { 'growth.hitting': 0.01 } },
  { a: 'indoor', b: 'dorm', effects: { 'growth.u23': 0.01 } },
  { a: 'dorm', b: 'school', effects: { rookieAdapt: 0.05 } },
  { a: 'academy', b: 'youthField', effects: { 'scouting.amateur': 0.03 } },
  { a: 'scoutCenter', b: 'dataCenter', effects: { 'scouting.amateur': 0.03 } },
  { a: 'museum', b: 'store', effects: { merchRevenue: 0.02 } },
  { a: 'partyDeck', b: 'ballpark', effects: { concessionRevenue: 0.02 } },
  { a: 'mediaCenter', b: 'ballpark', effects: { sponsorRevenue: 0.02 } },
  { a: 'fanHall', b: 'museum', effects: { fanInterest: 1 } },
  { a: 'recovery', b: 'busDepot', effects: { 'fatigue.road': -0.02 } },
];

/** The most the whole campus may add, beyond which a sum is cut (C8 checks these in the ten-season runs). The road
    toll is capped at the charter's half (spending.ts SPEND.charter.share): campus, the club's jet and a season's
    charter never take off more than half of it together. */
export const EFFECT_CAPS: Effects = {
  'growth.all': 0.1,
  'growth.pitching': 0.06,
  'growth.hitting': 0.06,
  'growth.fielding': 0.04,
  'growth.running': 0.04,
  'growth.young': 0.18,
  'growth.u23': 0.06,
  'injury.chance': -0.2,
  'injury.length': -0.25,
  'decline.veteran': -0.25,
  'fatigue.road': -0.5,
  attendance: 0.2,
  'newPitch.success': 15,
};

export const buildingDef = (id: string): BuildingDef => {
  const def = BUILDINGS.find((b) => b.id === id);
  if (!def) throw new Error(`Unknown campus building: ${id}`);
  return def;
};

/** The catalog building that stands for a facility kind of the game. */
export const buildingForFacility = (kind: string) => BUILDINGS.find((b) => b.legacy === kind) ?? null;
