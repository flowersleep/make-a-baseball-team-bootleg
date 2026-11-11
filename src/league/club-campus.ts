import {limitedClubIncome,addsClubIncome} from './club-scenario-limits';
import {policyEffect} from './club-policy-effects';
import { cityGoodwill } from './club-city-effects';
import { k } from '../i18n';
import { clubContentEnabled } from '../content/flags';
import { BUILDINGS, buildingDef, type EffectKey, type Effects } from '../content/campus/catalog';
import { levelsOf } from '../content/campus/levels';
import { busy, campusEffects, openWorks, place, placeProblem, upgrade, upgradeProblem, type CampusState } from '../content/campus/layout';
import { coversLegacyPlot, syncLegacyCampus } from '../content/campus/sync';
import { landQuote, leaseUpkeep } from '../content/campus/land';
import { playsHistory } from './era';
import { leagueProfile } from '../rules/profile';
import { payProfileUserExpense, profileUserSpendingCash } from './profile-user-payment';
import type { LeagueState } from './state';

type PlacementAction = { building: string; site: string; x: number; y: number; turned: boolean };
type LandAction = { site: string; x: number; y: number };
export type CampusAction =
  | ({ op: 'build' } & PlacementAction)
  | ({ op: 'move' } & PlacementAction)
  | { op: 'upgrade'; building: string }
  | ({ op: 'buy' } & LandAction)
  | ({ op: 'lease' } & LandAction)
  | ({ op: 'return' } & LandAction);

export const campusYear = (s: LeagueState) => (s.offseason?.year ?? s.year) + 1;
export const campusGoodwill = cityGoodwill;
export const viewCampus = (s: LeagueState) => syncLegacyCampus(s.user!, s.year);
export function syncCampus(s: LeagueState, season?: number): void {
  if (!clubContentEnabled() || !s.user) return;
  const campus = syncLegacyCampus(s.user, season ?? s.year);
  s.user.campus = season == null ? campus : openWorks(campus, season);
}
export const campusBusy = (s: LeagueState, next: number) => clubContentEnabled() && !!s.user?.campus && busy(s.user.campus, next);

const options = (s: LeagueState) => ({ history: playsHistory(), independent: !!s.user?.independent,
  internationalAcademy: leagueProfile().id === 'mlb' });
export function campusActionProblem(s: LeagueState, action: CampusAction): string | null {
  if (!clubContentEnabled() || !s.user) return 'disabled';
  if (s.phase !== 'offseason') return 'winter';
  const campus = viewCampus(s), next = campusYear(s);
  if (action.op === 'buy' || action.op === 'lease' || action.op === 'return') {
    const q = landQuote(campus, action.site, action.x, action.y, campusGoodwill(s), next);
    if (action.op === 'return') return q.canReturn ? null : 'land';
    if (!(action.op === 'buy' ? q.canBuy : q.canLease)) return 'land';
    return (action.op === 'buy' ? q.cost : q.annual) > profileUserSpendingCash(s) ? 'cash' : null;
  }
  if (!BUILDINGS.some(b => b.id === action.building)) return 'unknown';
  const def = buildingDef(action.building);
  if (['ballpark','office'].includes(def.id) || action.op !== 'move' && def.legacy) return 'legacy';
  if (action.op!=='move'&&!def.legacy&&limitedClubIncome(s)&&levelsOf(def).some(l=>addsClubIncome(l.effects))) return 'scenario';
  if (busy(campus,next)) return 'busy';
  const old = campus.placements.find(p => p.building === def.id);
  if (action.op === 'move' && (!old || old.readyIn >= next || old.upgrade)) return 'notReady';
  if (action.op === 'upgrade') {
    const problem = upgradeProblem(campus,def.id,next);
    if (problem) return problem;
    return levelsOf(def)[old!.level]!.cost > profileUserSpendingCash(s) ? 'cash' : null;
  }
  const candidate = { building: def.id, site: action.site, x: action.x, y: action.y, turned: action.turned };
  if (!Number.isInteger(action.x) || !Number.isInteger(action.y)) return 'offSite';
  const rest = action.op === 'move' ? { ...campus, placements: campus.placements.filter(p => p !== old) } : campus;
  const problem = placeProblem(rest, candidate, next, options(s));
  if (problem) return problem;
  if (coversLegacyPlot(rest,candidate)) return 'reserved';
  return action.op === 'build' && levelsOf(def)[0]!.cost > profileUserSpendingCash(s) ? 'cash' : null;
}

export function campusProblemText(problem: string): string {
  switch (problem) {
    case 'scenario': return k('port.content.scenario.incomeLocked');
    case 'winter': return k('port.content.campus.blockWinter');
    case 'busy': return k('port.content.campus.blockBusy');
    case 'cash': return k('port.content.campus.blockCash');
    case 'land': return k('port.content.campus.blockLand');
    case 'reserved': return k('port.content.campus.blockReserved');
    case 'era': return k('port.content.campus.blockEra');
    case 'needs': return k('port.content.campus.blockNeeds');
    default: return k('port.content.campus.blockPlacement');
  }
}

export function actCampus(s: LeagueState, action: CampusAction): void {
  const problem = campusActionProblem(s,action);
  if (problem) throw new Error(campusProblemText(problem));
  const user = s.user!, next = campusYear(s), year = next - 1;
  let campus = viewCampus(s), cost = 0;
  let label: string;
  if (action.op === 'buy' || action.op === 'lease' || action.op === 'return') {
    const q = landQuote(campus,action.site,action.x,action.y,campusGoodwill(s),next);
    label = k('port.content.campus.landLedger', { site: action.site, x: action.x + 1, y: action.y + 1 });
    if (action.op === 'buy') { cost = q.cost; campus = { ...campus, acquired: [...campus.acquired,q.cell] }; }
    else if (action.op === 'lease') campus = { ...campus, acquired: [...campus.acquired,q.cell], leases: [...campus.leases ?? [], { cell: q.cell, from: next }] };
    else campus = { ...campus, acquired: campus.acquired.filter(k => k !== q.cell),
      leases: campus.leases?.map(l => l.cell === q.cell && l.until == null ? { ...l, until: year } : l) };
  } else {
    const def = buildingDef(action.building);
    label = k('port.content.campus.buildLedger', { name: def.label });
    if (action.op === 'upgrade') {
      cost = levelsOf(def)[campus.placements.find(p => p.building === def.id)!.level]!.cost;
      campus = upgrade(campus,def.id,next);
    } else if (action.op === 'move') {
      campus = { ...campus, placements: campus.placements.map(p => p.building === def.id ?
        { ...p, site: action.site, x: action.x, y: action.y, turned: action.turned } : p) };
    } else {
      cost = levelsOf(def)[0]!.cost;
      campus = place(campus, { building: def.id, site: action.site, x: action.x, y: action.y, turned: action.turned }, next, options(s));
    }
  }
  if (cost) {
    if (!payProfileUserExpense(s,cost,'construction',`campus:${action.op}`)) user.fund -= cost;
    user.ledger.push({ year, label, amount: -cost, capital: true });
  }
  user.campus = campus;
  (user.log ??= []).push({ year, text: label });
}

type Cache = { year: number; extra: Effects };
const effectsCache = new WeakMap<CampusState, Cache>();
/** No per-player placement scan. Original facility arithmetic stays canonical; only extras are added. */
export function campusExtras(s: LeagueState, teamId = s.user?.teamId, year = s.year): Effects {
  if (!clubContentEnabled() || !s.user?.campus || teamId !== s.user.teamId) return {};
  const campus = s.user.campus, cached = effectsCache.get(campus);
  if (cached?.year === year) return cached.extra;
  const all = campusEffects(campus,year), legacy = campusEffects(campus,year,{extras:false});
  const extra: Effects = {};
  for (const key of Object.keys(all) as EffectKey[]) extra[key] = all[key]! - (legacy[key] ?? 0);
  effectsCache.set(campus, { year, extra });
  return extra;
}
export const campusEffect = (s: LeagueState, key: EffectKey, teamId = s.user?.teamId, year = s.year) => campusExtras(s,teamId,year)[key] ?? 0;

export function campusNewUpkeep(s: LeagueState, teamId = s.user?.teamId, season = s.year): { ballpark: number; training: number } {
  const out = { ballpark: 0, training: 0 };
  if (!clubContentEnabled() || !s.user?.campus || teamId !== s.user.teamId) return out;
  const campus = s.user.campus;
  for (const p of campus.placements) {
    const def = buildingDef(p.building);
    if (def.legacy || p.readyIn > season) continue;
    const level = p.upgrade && p.upgrade.readyIn <= season ? p.upgrade.level : p.level;
    out[p.site === 'farm' ? 'training' : 'ballpark'] += Math.round(levelsOf(def).slice(0,level).reduce((n,l) => n+l.upkeep,0)*(1+policyEffect(s,'upkeep',teamId)));
  }
  out.ballpark += leaseUpkeep(campus,season);
  return out;
}
