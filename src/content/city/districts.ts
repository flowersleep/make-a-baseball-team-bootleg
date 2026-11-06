/* The home city map (club-content foundation). It opens when the user's side owns the whole club — the parent company
   sold every share to the club (investments.ts `clubStake`) — because only then does the club, not the group, decide
   what to build around the park. Until then the city is shown greyed with what it would take.

   The city is a grid of districts around the park. Each district has a type and a few projects; a project costs money
   and the city's goodwill, takes seasons, and moves the district's numbers. The simulation reads only
   `cityEffects()` (C4 connects it to fans.ts attendance and finance.ts revenue). */

export type DistrictKind = 'ballpark' | 'commercial' | 'transit' | 'residential' | 'tourism' | 'business' | 'park';

export interface District {
  id: string;
  kind: DistrictKind;
  x: number;
  y: number;
  w: number;
  d: number;
  label: string;
}

export interface CityProject {
  id: string;
  district: DistrictKind;
  label: string;
  cost: number;
  /** City goodwill it needs (0–100) before the city will permit it. */
  goodwill: number;
  build: number;
  /** Effects once ready: attendance and revenue fractions, footfall (absolute, people a game day), goodwill. */
  effects: Partial<Record<'attendance' | 'footfall' | 'concessionRevenue' | 'merchRevenue' | 'sponsorRevenue' | 'goodwill' | 'roadFatigue', number>>;
  /** A request the city must grant (a subway stop): asked once a winter, granted by goodwill and a deterministic draw. */
  request?: boolean;
}

export const CITY_PROJECTS: readonly CityProject[] = [
  { id: 'plaza', district: 'commercial', label: '구장 앞 광장·푸드 스트리트', cost: 60_000, goodwill: 30, build: 1, effects: { footfall: 1500, concessionRevenue: 0.04 } },
  { id: 'mall', district: 'commercial', label: '복합 쇼핑몰 지분 개발', cost: 400_000, goodwill: 55, build: 3, effects: { footfall: 4000, merchRevenue: 0.06, sponsorRevenue: 0.03 } },
  { id: 'station', district: 'transit', label: '지하철역 신설 요청', cost: 150_000, goodwill: 70, build: 4, effects: { attendance: 0.06 }, request: true },
  { id: 'shuttle', district: 'transit', label: '경기일 셔틀·환승 주차장', cost: 20_000, goodwill: 10, build: 1, effects: { attendance: 0.015 } },
  { id: 'housing', district: 'residential', label: '선수단·직원 주거단지', cost: 250_000, goodwill: 40, build: 2, effects: { roadFatigue: -0.03, goodwill: 3 } },
  { id: 'youthTown', district: 'residential', label: '생활체육 야구 타운', cost: 80_000, goodwill: 20, build: 2, effects: { goodwill: 8, attendance: 0.01 } },
  { id: 'hotel', district: 'tourism', label: '관광호텔·원정 팬 패키지', cost: 350_000, goodwill: 45, build: 3, effects: { footfall: 1200, concessionRevenue: 0.03 } },
  { id: 'festival', district: 'tourism', label: '야구 축제 거리(시즌 개막 주간)', cost: 15_000, goodwill: 15, build: 1, effects: { attendance: 0.01, goodwill: 4 } },
  { id: 'office', district: 'business', label: '스폰서 기업 입주 빌딩', cost: 500_000, goodwill: 60, build: 3, effects: { sponsorRevenue: 0.08 } },
  { id: 'river', district: 'park', label: '수변 공원·야외 상영 광장', cost: 70_000, goodwill: 25, build: 2, effects: { goodwill: 6, footfall: 800 } },
];

/** A 5×5 district map around the park (the middle). Deterministic from the city id so every club's city differs a little. */
export function cityLayout(cityId: string): District[] {
  let h = 2166136261;
  for (const ch of cityId) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const ring: DistrictKind[] = ['commercial', 'transit', 'residential', 'tourism', 'business', 'park', 'residential', 'commercial'];
  const spots: [number, number][] = [[0, 0], [2, 0], [4, 0], [4, 2], [4, 4], [2, 4], [0, 4], [0, 2]];
  const out: District[] = [{ id: 'park', kind: 'ballpark', x: 2, y: 2, w: 1, d: 1, label: '홈구장' }];
  spots.forEach(([x, y], i) => {
    const kind = ring[(i + (h % ring.length)) % ring.length]!;
    out.push({ id: `d${i}`, kind, x, y, w: 1, d: 1, label: kind });
  });
  return out;
}

export interface CityState {
  /** The user's side's share of the club (0–1). The map opens at 1. */
  stake: number;
  goodwill: number;
  projects: { id: string; readyIn: number }[];
}

export const cityOpen = (s: Pick<CityState, 'stake'>) => s.stake >= 1;

export function cityProblem(s: CityState, id: string): 'closed' | 'unknown' | 'built' | 'goodwill' | null {
  if (!cityOpen(s)) return 'closed';
  const p = CITY_PROJECTS.find((q) => q.id === id);
  if (!p) return 'unknown';
  if (s.projects.some((q) => q.id === id)) return 'built';
  if (s.goodwill < p.goodwill) return 'goodwill';
  return null;
}

export function cityEffects(s: CityState, season: number): CityProject['effects'] {
  const sum: CityProject['effects'] = {};
  for (const q of s.projects) {
    if (q.readyIn > season) continue;
    const p = CITY_PROJECTS.find((x) => x.id === q.id);
    if (!p) continue;
    for (const [k, v] of Object.entries(p.effects) as [keyof CityProject['effects'], number][]) sum[k] = (sum[k] ?? 0) + v;
  }
  return sum;
}
