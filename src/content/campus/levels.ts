/* The game's own facilities' levels on the campus (club-content foundation). A legacy building's levels are the
   game's: price, upkeep and build time from facilities.ts `facilitySpec` (which already scales them for another
   league), and effects that restate facilities.ts's own arrays (facilityGrowth, facilityInjury, facilityRehab,
   facilityAging, premiumShare, scoreboardDemand, concessionsShare). tests/club-content.test.ts holds the two together;
   if facilities.ts changes, this table changes with it. */
import { contentMoney } from '../money';
import { facilitySpec } from '../../league/facilities';
import type { FacilityKind } from '../../league/state';
import type { BuildingDef, BuildingLevel, Effects } from './catalog';

/** Each level's total effect, as facilities.ts reads it. */
export const LEGACY_EFFECTS: Record<FacilityKind, Effects[]> = {
  indoor: [{ 'growth.all': 0.03 }, { 'growth.all': 0.06 }],
  analytics: [{ 'growth.all': 0.02, analysts: 3 }, { 'growth.all': 0.04, analysts: 5 }],
  futuresPark: [{ 'growth.young': 0.05 }, { 'growth.young': 0.1 }, { 'growth.young': 0.15 }],
  dorm: [{ 'growth.u23': 0.04 }],
  turf: [{ 'injury.chance': -0.05 }],
  gym: [{ 'injury.chance': -0.06, 'decline.veteran': -0.1 }, { 'injury.chance': -0.12, 'decline.veteran': -0.2 }],
  rehab: [{ 'injury.length': -0.08 }, { 'injury.length': -0.15 }],
  premium: [{ premiumRevenue: 0.06 }, { premiumRevenue: 0.12 }],
  scoreboard: [{ attendance: 0.03 }],
  remodel: [{ attendance: 0.04 }, { attendance: 0.08 }, { attendance: 0.13 }],
  concessions: [{ concessionRevenue: 0.15 }, { concessionRevenue: 0.3 }],
};

/** A building's levels: the game's for a legacy one, the catalog's for a new one. */
export function levelsOf(def: BuildingDef): BuildingLevel[] {
  if (!def.legacy) return def.levels.map(l => ({ ...l, cost: contentMoney(l.cost), upkeep: contentMoney(l.upkeep) }));
  const kind = def.legacy as FacilityKind;
  const spec = facilitySpec(kind);
  const effects = LEGACY_EFFECTS[kind];
  if (!effects || effects.length !== spec.levels.length) throw new Error(`Legacy effects out of step with facilities.ts: ${kind}`);
  return spec.levels.map((l, i) => ({ cost: l.cost, upkeep: l.upkeep, build: l.build, effects: effects[i]! }));
}

