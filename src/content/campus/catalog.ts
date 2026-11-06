/* Club campus (club-content plan, foundation). The facilities a club can place on its campus map, grouped by the
   part of the club they serve. This file is data only: nothing in the simulation reads it yet (CLUB-CONTENT-HANDOFF.md
   step C1 connects it to league/facilities.ts).

   Costs and upkeep are in the KBO's storage unit (만 원) and are game assumptions; another league scales them through
   its profile's currency when C1 connects the catalog (never by reading KBO numbers in another league).

   An effect is a named modifier, not code: the simulation decides what `growth.pitching: 0.04` means when C1 wires it.
   `legacy` names the existing facility kind (state.ts FacilityKind) a building replaces, so existing saves map onto the
   map without losing what they built. */

export type CampusZone = 'stadium' | 'training' | 'development' | 'operations' | 'community';

/** Effect keys the simulation will read (C1). Values are fractions (0.04 = +4%) unless the key says otherwise. */
export type EffectKey =
  | 'attendance'
  | 'capacity' // seats (absolute)
  | 'premiumRevenue'
  | 'merchRevenue'
  | 'concessionRevenue'
  | 'sponsorRevenue'
  | 'mediaReputation'
  | 'fanSupport'
  | 'growth.all'
  | 'growth.pitching'
  | 'growth.hitting'
  | 'growth.fielding'
  | 'growth.running'
  | 'growth.young' // 24 and under
  | 'decline.veteran' // negative = slower decline
  | 'injury.chance'
  | 'injury.length'
  | 'fatigue.road'
  | 'newPitch.success' // percentage points
  | 'scouting.amateur'
  | 'scouting.foreign'
  | 'localProspects'
  | 'coachGrowth'
  | 'rookieAdapt'
  | 'dataStaff'; // analysts (absolute)

export interface BuildingLevel {
  cost: number;
  upkeep: number;
  /** Seasons until ready. */
  build: number;
  effects: Partial<Record<EffectKey, number>>;
}

export interface BuildingDef {
  id: string;
  zone: CampusZone;
  /** Footprint on the campus grid (cells). */
  w: number;
  d: number;
  /** Height of the block drawn on the 3D map (cells, purely visual). */
  h: number;
  levels: BuildingLevel[];
  /** Existing facility kind this replaces (state.ts FacilityKind). */
  legacy?: string;
  /** Only on a profile whose features allow it (C1 checks the profile). */
  needs?: 'internationalAcademy' | 'fullOwnership';
  /** i18n keys are added in C1; the Korean name is the working label. */
  label: string;
}

const L = (cost: number, upkeep: number, build: number, effects: BuildingLevel['effects']): BuildingLevel => ({ cost, upkeep, build, effects });

export const BUILDINGS: readonly BuildingDef[] = [
  // 구장 단지 — money and fans
  { id: 'ballpark', zone: 'stadium', w: 4, d: 4, h: 2, label: '홈구장', levels: [L(0, 0, 0, {})] },
  { id: 'premium', zone: 'stadium', w: 2, d: 1, h: 2, label: '스카이박스·프리미엄석', legacy: 'premium', levels: [L(150_000, 8_000, 1, { premiumRevenue: 0.15 }), L(250_000, 12_000, 1, { premiumRevenue: 0.3 })] },
  { id: 'scoreboard', zone: 'stadium', w: 2, d: 1, h: 3, label: '대형 전광판', legacy: 'scoreboard', levels: [L(120_000, 5_000, 1, { attendance: 0.02, sponsorRevenue: 0.05 })] },
  { id: 'partyDeck', zone: 'stadium', w: 2, d: 1, h: 1, label: '외야 파티석·바비큐존', levels: [L(60_000, 3_000, 1, { attendance: 0.015, concessionRevenue: 0.08 })] },
  { id: 'kidsZone', zone: 'stadium', w: 1, d: 1, h: 1, label: '키즈 존', levels: [L(20_000, 1_000, 1, { attendance: 0.01, fanSupport: 2 })] },
  { id: 'store', zone: 'stadium', w: 1, d: 1, h: 1, label: '구단 스토어', levels: [L(30_000, 2_000, 1, { merchRevenue: 0.1 }), L(60_000, 3_000, 1, { merchRevenue: 0.18 })] },
  { id: 'foodcourt', zone: 'stadium', w: 2, d: 1, h: 1, label: '푸드코트', legacy: 'concessions', levels: [L(80_000, 4_000, 1, { concessionRevenue: 0.15 })] },
  { id: 'museum', zone: 'stadium', w: 2, d: 1, h: 2, label: '구단 박물관·명예의 전당', levels: [L(40_000, 2_000, 1, { attendance: 0.01, merchRevenue: 0.04 }), L(80_000, 3_000, 1, { attendance: 0.02, merchRevenue: 0.08 })] },
  { id: 'mediaCenter', zone: 'stadium', w: 1, d: 1, h: 2, label: '미디어센터·중계 스튜디오', levels: [L(35_000, 3_000, 1, { mediaReputation: 4, sponsorRevenue: 0.04 })] },

  // 훈련 시설 — the first team's growth and health
  { id: 'indoor', zone: 'training', w: 2, d: 2, h: 2, label: '실내연습장', legacy: 'indoor', levels: [L(150_000, 6_000, 1, { 'growth.all': 0.02 }), L(300_000, 9_000, 1, { 'growth.all': 0.04 })] },
  { id: 'gym', zone: 'training', w: 1, d: 1, h: 1, label: '웨이트센터', legacy: 'gym', levels: [L(80_000, 3_000, 1, { 'growth.hitting': 0.03, 'decline.veteran': -0.05 })] },
  { id: 'rehab', zone: 'training', w: 1, d: 1, h: 1, label: '재활센터', legacy: 'rehab', levels: [L(100_000, 5_000, 1, { 'injury.length': -0.1 })] },
  { id: 'pitchLab', zone: 'training', w: 1, d: 1, h: 1, label: '피칭 랩', levels: [L(70_000, 6_000, 1, { 'growth.pitching': 0.04, 'newPitch.success': 10 })] },
  { id: 'hitLab', zone: 'training', w: 1, d: 1, h: 1, label: '타격 랩(배팅 터널)', levels: [L(60_000, 5_000, 1, { 'growth.hitting': 0.04 })] },
  { id: 'bullpenHall', zone: 'training', w: 2, d: 1, h: 1, label: '불펜동(마운드 6면)', levels: [L(50_000, 2_000, 1, { 'growth.pitching': 0.02, 'injury.chance': -0.03 })] },
  { id: 'defenseField', zone: 'training', w: 2, d: 2, h: 0, label: '수비 훈련장(인필드 반면)', levels: [L(40_000, 2_000, 1, { 'growth.fielding': 0.04 })] },
  { id: 'runTrack', zone: 'training', w: 2, d: 1, h: 0, label: '주루 트랙', levels: [L(15_000, 500, 1, { 'growth.running': 0.04 })] },
  { id: 'motionLab', zone: 'training', w: 1, d: 1, h: 1, label: '동작 분석실', levels: [L(90_000, 8_000, 2, { 'injury.chance': -0.08, 'growth.pitching': 0.02 })] },
  { id: 'aquaRehab', zone: 'training', w: 1, d: 1, h: 1, label: '수중 재활풀', levels: [L(45_000, 2_500, 1, { 'injury.length': -0.06 })] },
  { id: 'recovery', zone: 'training', w: 1, d: 1, h: 1, label: '수면·회복센터', levels: [L(30_000, 2_000, 1, { 'fatigue.road': -0.08, 'injury.chance': -0.03 })] },
  { id: 'kitchen', zone: 'training', w: 1, d: 1, h: 1, label: '영양 센터(선수 식당)', levels: [L(20_000, 3_000, 1, { 'injury.chance': -0.02, 'decline.veteran': -0.03 })] },
  { id: 'visionLab', zone: 'training', w: 1, d: 1, h: 1, label: '시력·인지 훈련실(VR 타격)', levels: [L(25_000, 2_000, 1, { 'growth.hitting': 0.02, 'growth.young': 0.02 })] },

  // 육성 단지 — the farm and the future
  { id: 'futuresPark', zone: 'development', w: 3, d: 3, h: 1, label: '2군 구장', legacy: 'futuresPark', levels: [L(2_500_000, 50_000, 2, { 'growth.young': 0.04 }), L(1_500_000, 70_000, 1, { 'growth.young': 0.07 }), L(2_000_000, 90_000, 1, { 'growth.young': 0.1 })] },
  { id: 'rehabSquad', zone: 'development', w: 2, d: 1, h: 1, label: '3군·재활군 훈련장', levels: [L(150_000, 6_000, 1, { 'injury.length': -0.05, 'growth.young': 0.02 })] },
  { id: 'dorm', zone: 'development', w: 1, d: 1, h: 2, label: '기숙사', legacy: 'dorm', levels: [L(60_000, 1_000, 1, { rookieAdapt: 0.2 })] },
  { id: 'academy', zone: 'development', w: 2, d: 2, h: 1, label: '유소년 아카데미', levels: [L(120_000, 10_000, 2, { localProspects: 0.15, fanSupport: 2 })] },
  { id: 'intlAcademy', zone: 'development', w: 2, d: 2, h: 1, label: '해외 아카데미', needs: 'internationalAcademy', levels: [L(200_000, 15_000, 2, { 'scouting.foreign': 0.2 })] },
  { id: 'scoutCenter', zone: 'development', w: 1, d: 1, h: 1, label: '스카우트 센터(영상 분석)', levels: [L(40_000, 4_000, 1, { 'scouting.amateur': 0.15 })] },
  { id: 'coachAcademy', zone: 'development', w: 1, d: 1, h: 1, label: '코치 아카데미', levels: [L(30_000, 3_000, 1, { coachGrowth: 0.2 })] },
  { id: 'school', zone: 'development', w: 1, d: 1, h: 1, label: '교육관(어학·멘탈)', levels: [L(15_000, 1_500, 1, { rookieAdapt: 0.1, 'growth.young': 0.01 })] },

  // 운영 — the front office
  { id: 'office', zone: 'operations', w: 2, d: 1, h: 3, label: '구단 사무동', legacy: 'remodel', levels: [L(0, 0, 0, {}), L(100_000, 3_000, 1, { sponsorRevenue: 0.03 })] },
  { id: 'dataCenter', zone: 'operations', w: 1, d: 1, h: 2, label: '분석 데이터센터', legacy: 'analytics', levels: [L(300_000, 20_000, 1, { dataStaff: 2 }), L(500_000, 30_000, 1, { dataStaff: 4 })] },
  { id: 'medical', zone: 'operations', w: 1, d: 1, h: 2, label: '메디컬센터', levels: [L(80_000, 6_000, 1, { 'injury.chance': -0.04, 'injury.length': -0.04 })] },
  { id: 'busDepot', zone: 'operations', w: 2, d: 1, h: 1, label: '구단 버스 차고', levels: [L(12_000, 1_000, 1, { 'fatigue.road': -0.05 })] },

  // 지역 — fans and the city (beside the park; the city map itself is city/districts.ts)
  { id: 'hotel', zone: 'community', w: 2, d: 2, h: 4, label: '구단 호텔', needs: 'fullOwnership', levels: [L(400_000, 15_000, 2, { attendance: 0.02, concessionRevenue: 0.05 })] },
  { id: 'fanHall', zone: 'community', w: 1, d: 1, h: 1, label: '팬 체험관', levels: [L(25_000, 1_500, 1, { fanSupport: 3, merchRevenue: 0.03 })] },
  { id: 'cafe', zone: 'community', w: 1, d: 1, h: 1, label: '야구 테마 카페', levels: [L(8_000, 500, 1, { concessionRevenue: 0.02, fanSupport: 1 })] },
  { id: 'youthField', zone: 'community', w: 2, d: 2, h: 0, label: '유소년 야구장', levels: [L(25_000, 1_000, 1, { localProspects: 0.05, fanSupport: 2 })] },
  { id: 'amateurField', zone: 'community', w: 2, d: 2, h: 0, label: '사회인 야구장(대관)', levels: [L(30_000, 1_500, 1, { fanSupport: 1, concessionRevenue: 0.01 })] },
];

/** Neighbours that work better together (either order). A bonus applies when the two footprints share an edge. */
export interface Synergy {
  a: string;
  b: string;
  effects: Partial<Record<EffectKey, number>>;
}

export const SYNERGIES: readonly Synergy[] = [
  { a: 'pitchLab', b: 'motionLab', effects: { 'newPitch.success': 5 } },
  { a: 'pitchLab', b: 'rehab', effects: { 'injury.length': -0.05 } },
  { a: 'rehab', b: 'aquaRehab', effects: { 'injury.length': -0.03 } },
  { a: 'rehab', b: 'medical', effects: { 'injury.length': -0.03 } },
  { a: 'gym', b: 'kitchen', effects: { 'decline.veteran': -0.03 } },
  { a: 'hitLab', b: 'visionLab', effects: { 'growth.hitting': 0.02 } },
  { a: 'indoor', b: 'dorm', effects: { 'growth.young': 0.03 } },
  { a: 'dorm', b: 'school', effects: { rookieAdapt: 0.1 } },
  { a: 'academy', b: 'youthField', effects: { localProspects: 0.05 } },
  { a: 'scoutCenter', b: 'dataCenter', effects: { 'scouting.amateur': 0.05 } },
  { a: 'museum', b: 'store', effects: { merchRevenue: 0.04 } },
  { a: 'partyDeck', b: 'foodcourt', effects: { concessionRevenue: 0.04 } },
  { a: 'mediaCenter', b: 'scoreboard', effects: { sponsorRevenue: 0.03 } },
  { a: 'fanHall', b: 'museum', effects: { fanSupport: 2 } },
  { a: 'recovery', b: 'busDepot', effects: { 'fatigue.road': -0.03 } },
];

export const buildingDef = (id: string): BuildingDef => {
  const def = BUILDINGS.find((b) => b.id === id);
  if (!def) throw new Error(`Unknown campus building: ${id}`);
  return def;
};
