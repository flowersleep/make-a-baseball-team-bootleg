/* How a facility's construction is paid (the user's request, from the facility mockup), and how the user's facilities
   compare with the league's. Paying from the club's cash is the game's own way and stays the default; the other
   three are club content:
   - the parent company pays it all when it says yes; the chance follows the owner's trust;
   - a naming-rights sponsor pays half and the fans like it a little less;
   - the home city pays 40% when its goodwill is high enough.
   A refused request closes that way for the winter. Other clubs have no facility records of their own, so their levels
   in the comparison are estimated from their market and are shown as estimates. */
import { hashUnit } from '../draftroom';
import { clubContentEnabled } from '../content/flags';
import { cityGoodwill } from './club-city-effects';
import { clubState, initialClubState } from './fans';
import { leagueProfile } from '../rules/profile';
import type { FacilityKind, LeagueState } from './state';
import type { TeamId } from '../model/types';

export type FacilityFunding = 'fund' | 'parent' | 'naming' | 'city';
export const FUNDING_ORDER: readonly FacilityFunding[] = ['fund', 'parent', 'naming', 'city'];

/** The club's share of the cost for each way. */
export const FUNDING_SHARE: Record<FacilityFunding, number> = { fund: 1, parent: 0, naming: 0.5, city: 0.6 };

export interface FundingOption {
  id: FacilityFunding;
  /** What the club pays itself. */
  clubCost: number;
  /** Chance the request is granted (1 for the club's own cash and the sponsor). */
  chance: number;
  /** Why this way is closed now, as a message key, or null. */
  closed: 'noParent' | 'refused' | 'goodwill' | null;
}

const season = (s: LeagueState) => s.offseason?.year ?? s.year;

export function fundingOptions(s: LeagueState, cost: number): FundingOption[] {
  const u = s.user;
  if (!u) return [];
  const all = clubContentEnabled() ? FUNDING_ORDER : (['fund'] as const);
  const refused = u.fundingRefused?.year === season(s) ? u.fundingRefused.ways : [];
  const trust = u.trust ?? 50, goodwill = cityGoodwill(s);
  return all.map((id) => {
    const chance = id === 'parent' ? Math.max(0.05, Math.min(0.85, (trust - 35) / 70)) : id === 'city' ? Math.max(0, Math.min(0.9, (goodwill - 20) / 80)) : 1;
    const closed = id === 'parent' && (u.settings.parentType === 'namingRights' || u.independent !== undefined) ? 'noParent'
      : refused.includes(id) ? 'refused'
      : id === 'city' && goodwill < 40 ? 'goodwill'
      : null;
    return { id, clubCost: Math.round(cost * FUNDING_SHARE[id]), chance, closed };
  });
}

/** Asks for the money. True when the way is granted (always, for the club's own cash and the sponsor). */
export function requestFunding(s: LeagueState, kind: FacilityKind, level: number, way: FacilityFunding, cost: number): boolean {
  const u = s.user!;
  const o = fundingOptions(s, cost).find((x) => x.id === way);
  if (!o || o.closed) return false;
  if (o.chance >= 1) return true;
  const granted = hashUnit(`${s.seed}|facility-funding:${u.teamId}:${kind}:${level}:${season(s)}:${way}`) < o.chance;
  if (!granted) {
    const year = season(s);
    const ways = u.fundingRefused?.year === year ? u.fundingRefused.ways : [];
    u.fundingRefused = { year, ways: [...ways, way] };
  }
  return granted;
}

/** After a sponsor's money: the fans like it a little less. */
export function afterFunding(s: LeagueState, way: FacilityFunding): void {
  if (way !== 'naming' || !s.user) return;
  const club = clubState(s, s.user.teamId);
  club.popularity = Math.max(0, club.popularity - 1);
}

/** The league's levels of one facility: the user's real level and an estimate for each other club. */
export function leagueFacilityLevels(s: LeagueState, kind: FacilityKind, maxLevel: number, userLevel: number): { teamId: TeamId; level: number; estimate: boolean }[] {
  const teams = s.teams.filter((t) => t.firstTeamFrom !== null && t.firstTeamFrom <= s.year);
  const market = (id: TeamId) => leagueProfile().clubData.attendance.popularity[id] ?? (s.clubs?.[id] ?? initialClubState(s, id)).popularity;
  const order = [...teams].sort((a, b) => market(b.id) - market(a.id)).map((t) => t.id);
  return teams.map((t) => {
    if (t.id === s.user?.teamId) return { teamId: t.id, level: userLevel, estimate: false };
    const f = order.length > 1 ? 1 - order.indexOf(t.id) / (order.length - 1) : 0.5;
    const jitter = hashUnit(`${s.seed}|facility-rival:${t.id}:${kind}`) - 0.5;
    return { teamId: t.id, level: Math.max(0, Math.min(maxLevel, Math.round(f * maxLevel * 0.85 + jitter))), estimate: true };
  }).sort((a, b) => b.level - a.level);
}

/** How many clubs in the league run an investment: an estimate from each rival's market and the price (0-1 of the
   dearest), plus the user's own. */
export function leagueInvestmentCount(s: LeagueState, id: string, priceShare: number, mine: boolean): { count: number; total: number } {
  const teams = s.teams.filter((t) => t.firstTeamFrom !== null && t.firstTeamFrom <= s.year);
  const market = (tid: TeamId) => leagueProfile().clubData.attendance.popularity[tid] ?? (s.clubs?.[tid] ?? initialClubState(s, tid)).popularity;
  const order = [...teams].sort((a, b) => market(b.id) - market(a.id)).map((t) => t.id);
  let count = mine ? 1 : 0;
  for (const t of teams) {
    if (t.id === s.user?.teamId) continue;
    const f = order.length > 1 ? 1 - order.indexOf(t.id) / (order.length - 1) : 0.5;
    if (f * 0.9 + (hashUnit(`${s.seed}|invest-rival:${t.id}:${id}`) - 0.5) * 0.5 > priceShare * 0.8) count++;
  }
  return { count, total: teams.length };
}
