/* The home city map (club-content foundation). It sits on two things the game already has (league/spending.ts), and
   must not contradict either:

   - 구단 독립 (`independence`): the club buys itself out of its owner in one payment, priced by the owner's kind
     (SPEND.independence; a profile's economy for another league), in a winter, and not in a scenario that locks the
     general manager's firing. Only an independent club (`user.independent` set) decides what is built around its park,
     so the map opens then — there are no partial stakes.
   - 연고지 투자 (`city`): the three tiers any club may put into its city once a winter, which grow the fan base by a
     share that fades with every earlier investment (SPEND.city.fade) and moves with the market. They stay as they are,
     for every club. On the map they show as the city's growth (transit, housing) once it opens.

   A district project shares that winter slot (spending.cityYear: one city investment or one project a winter), counts
   as one more investment for the fade (spending.cityCount), and its fan-base gain fades the same way, so the map adds
   choices, not a second stack of the same effect. Its other effects (footfall for the shops, sponsors, the road) are
   new. The simulation reads `cityEffects()` (C4). */
import { k } from '../../i18n/index';

export type DistrictKind = 'ballpark' | 'commercial' | 'transit' | 'residential' | 'tourism' | 'business' | 'park';

export interface District {
  id: string;
  kind: DistrictKind;
  /** Block on the 3×3 district grid (the park in the middle). */
  x: number;
  y: number;
}

export interface CityProject {
  id: string;
  district: DistrictKind;
  label: string;
  cost: number;
  /** City goodwill it needs (0–100) before the city will permit it. */
  goodwill: number;
  build: number;
  /** Fan base share before the fade (as spending.ts cityGain), and the new effects: footfall (people a game day),
      revenue shares, road toll, goodwill. */
  effects: Partial<Record<'popularity' | 'footfall' | 'concessionRevenue' | 'merchRevenue' | 'sponsorRevenue' | 'goodwill' | 'fatigue.road', number>>;
  /** A request the city must grant (a subway stop): asked once a winter, granted by goodwill and a deterministic draw. */
  request?: boolean;
}

export const CITY_PROJECTS: readonly CityProject[] = [
  { id: 'plaza', district: 'commercial', label: k('port.content.city.plaza'), cost: 60_000, goodwill: 30, build: 1, effects: { footfall: 1500, concessionRevenue: 0.03 } },
  { id: 'mall', district: 'commercial', label: k('port.content.city.mall'), cost: 400_000, goodwill: 55, build: 3, effects: { footfall: 4000, merchRevenue: 0.05, sponsorRevenue: 0.02 } },
  { id: 'station', district: 'transit', label: k('port.content.city.station'), cost: 150_000, goodwill: 70, build: 4, effects: { popularity: 0.04 }, request: true },
  { id: 'shuttle', district: 'transit', label: k('port.content.city.shuttle'), cost: 20_000, goodwill: 10, build: 1, effects: { popularity: 0.01 } },
  { id: 'housing', district: 'residential', label: k('port.content.city.housing'), cost: 250_000, goodwill: 40, build: 2, effects: { 'fatigue.road': -0.02, goodwill: 3 } },
  { id: 'youthTown', district: 'residential', label: k('port.content.city.youthTown'), cost: 80_000, goodwill: 20, build: 2, effects: { goodwill: 8 } },
  { id: 'hotel', district: 'tourism', label: k('port.content.city.hotel'), cost: 350_000, goodwill: 45, build: 3, effects: { footfall: 1200, concessionRevenue: 0.02 } },
  { id: 'festival', district: 'tourism', label: k('port.content.city.festival'), cost: 15_000, goodwill: 15, build: 1, effects: { goodwill: 4 } },
  { id: 'office', district: 'business', label: k('port.content.city.office'), cost: 500_000, goodwill: 60, build: 3, effects: { sponsorRevenue: 0.06 } },
  { id: 'river', district: 'park', label: k('port.content.city.river'), cost: 70_000, goodwill: 25, build: 2, effects: { goodwill: 6, footfall: 800 } },
];

/** The eight blocks around the park, by the city's id (the same city always looks the same). */
export function cityLayout(cityId: string): District[] {
  let h = 2166136261;
  for (const ch of cityId) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const ring: DistrictKind[] = ['commercial', 'transit', 'residential', 'tourism', 'business', 'park', 'residential', 'commercial'];
  const spots: [number, number][] = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]];
  return [{ id: 'park', kind: 'ballpark', x: 1, y: 1 }, ...spots.map(([x, y], i) => ({ id: `d${i}`, kind: ring[(i + (h % ring.length)) % ring.length]!, x, y }))];
}

export interface CityState {
  /** spending.ts: the winter of independence (the map opens), the last city investment's winter and how many. */
  independent?: number;
  cityYear?: number;
  cityCount?: number;
  goodwill: number;
  projects: { id: string; readyIn: number }[];
}

export const cityOpen = (s: Pick<CityState, 'independent'>) => !!s.independent;

export function cityProblem(s: CityState, id: string, year: number): 'closed' | 'unknown' | 'built' | 'goodwill' | 'thisWinter' | null {
  if (!cityOpen(s)) return 'closed';
  const p = CITY_PROJECTS.find((q) => q.id === id);
  if (!p) return 'unknown';
  if (s.projects.some((q) => q.id === id)) return 'built';
  if (s.cityYear === year) return 'thisWinter';
  if (s.goodwill < p.goodwill) return 'goodwill';
  return null;
}

/** Starts a project in the winter of `year`: takes the winter's city slot and counts for the fade. The fan-base gain
    is fixed now, faded by the investments before it (spending.ts cityGain's `fade ** cityCount`). */
export function startProject(s: CityState, id: string, year: number, fade: number): { state: CityState; popularity: number } {
  const problem = cityProblem(s, id, year);
  if (problem) throw new Error(`Cannot start ${id}: ${problem}`);
  const p = CITY_PROJECTS.find((q) => q.id === id)!;
  const popularity = (p.effects.popularity ?? 0) * fade ** (s.cityCount ?? 0);
  return {
    state: { ...s, cityYear: year, cityCount: (s.cityCount ?? 0) + 1, projects: [...s.projects, { id, readyIn: year + p.build }] },
    popularity,
  };
}

/** The new effects of ready projects (popularity is applied once, at the start, as a city investment is). */
export function cityEffects(s: CityState, season: number): Omit<CityProject['effects'], 'popularity'> {
  const sum: Omit<CityProject['effects'], 'popularity'> = {};
  for (const q of s.projects) {
    if (q.readyIn > season) continue;
    const p = CITY_PROJECTS.find((x) => x.id === q.id);
    if (!p) continue;
    for (const [k, v] of Object.entries(p.effects) as [keyof CityProject['effects'], number][]) if (k !== 'popularity') sum[k] = (sum[k] ?? 0) + v;
  }
  return sum;
}
