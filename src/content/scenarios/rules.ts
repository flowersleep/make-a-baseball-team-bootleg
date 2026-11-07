/* League scenarios, the rules (league-scenarios foundation): which club a takeover gives, what the general manager
   finds there, and which medal a run has earned. Pure: plain inputs, no league state, no random numbers, so the
   engine can call them from wherever it keeps the facts (C-steps in docs/LEAGUE-SCENARIOS-HANDOFF.md). */
import type { Goal, LeagueScenario, Medals, Mods, Pick } from './catalog';

export type Medal = 'gold' | 'silver' | 'bronze';

/** What a takeover needs to know about each club at the start. */
export interface ClubSnapshot {
  id: string;
  city: string;
  /** Last season's rank in the whole league (1 = best record). */
  rank: number;
  champion: boolean;
  /** Market size (any unit; only the order matters). */
  market: number;
  payroll: number;
  /** The last season it won the title (null: never). */
  lastTitle: number | null;
  /** Rents a park that another club owns or shares. */
  tenant?: boolean;
}

/** The clubs a pick rule allows, best candidates first. Deterministic: ties go to the lower id. */
export function pickClubs(pick: Pick, clubs: readonly ClubSnapshot[], year: number): string[] {
  const by = (f: (c: ClubSnapshot) => number) => [...clubs].sort((a, b) => f(a) - f(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (pick === 'choose') return by((c) => c.rank).map((c) => c.id);
  if (pick === 'bottom3') return by((c) => -c.rank).slice(0, 3).map((c) => c.id);
  if (pick === 'worst') return by((c) => -c.rank).slice(0, 1).map((c) => c.id);
  if (pick === 'champion') { const ch = clubs.filter((c) => c.champion); return (ch.length ? by((c) => (c.champion ? 0 : 1)).slice(0, 1) : by((c) => c.rank).slice(0, 1)).map((c) => c.id); }
  if (pick === 'smallestMarket') return by((c) => c.market).slice(0, 1).map((c) => c.id);
  if (pick === 'lowestPayroll') return by((c) => c.payroll).slice(0, 3).map((c) => c.id);
  if (pick === 'longestDrought') return by((c) => -(year - (c.lastTitle ?? -Infinity))).slice(0, 1).map((c) => c.id);
  if ('club' in pick) return clubs.some((c) => c.id === pick.club) ? [pick.club] : [];
  const inCity = clubs.filter((c) => c.city === pick.city && (!pick.tenant || c.tenant));
  return by((c) => c.rank).filter((c) => inCity.includes(c)).map((c) => c.id);
}

/** What the general manager finds and is given on taking over (multiples the engine applies to its own values). */
export interface TakeoverPackage {
  /** × the club's own fund at the start (the club's books are inherited, not replaced). */
  fund: number;
  /** × the club's current payroll as the budget, or a fixed share of the league average when capped. */
  payroll: { of: 'club' | 'leagueAverage'; times: number };
  /** × the owner's usual support. */
  support: number;
  /** The owner's trust at the start (0–100, the game's user.trust). */
  trust: number;
  /** Seasons judged without results. */
  grace: number;
  trustLoss: number;
  /** Owner's first-season rank goal: about where the club finished, a little better. */
  rankGoal: number;
  /** Facility levels at least these (an AI club's facilities are assumed from its market; see facilitiesFor). */
  facilities: Record<string, number>;
}

/** An AI club's facilities as the game assumes them (facilities.ts: AI clubs "have their facilities already"), by
    market order: the top third have the second levels, the middle the first, the bottom third little. The engine
    may replace this with what it knows; the takeover only needs a starting campus. */
export function facilitiesFor(marketOrder: number, clubs: number): Record<string, number> {
  const third = marketOrder / Math.max(1, clubs - 1);
  const lvl = third <= 1 / 3 ? 2 : third <= 2 / 3 ? 1 : 0;
  return { indoor: lvl, gym: lvl, rehab: Math.max(1, lvl), analytics: lvl, futuresPark: Math.max(1, lvl), dorm: 1, premium: lvl, scoreboard: lvl > 0 ? 1 : 0, turf: lvl > 1 ? 1 : 0, concessions: lvl };
}

export function takeoverPackage(def: LeagueScenario, club: ClubSnapshot, clubs: readonly ClubSnapshot[]): TakeoverPackage {
  const m: Mods = def.mods;
  const order = [...clubs].sort((a, b) => b.market - a.market || (a.id < b.id ? -1 : 1)).findIndex((c) => c.id === club.id);
  const base = facilitiesFor(order, clubs.length);
  const facilities = { ...base };
  for (const [kind, lvl] of Object.entries(m.facilities ?? {})) facilities[kind] = Math.max(facilities[kind] ?? 0, lvl);
  return {
    fund: m.money?.fund ?? 1,
    payroll: m.payrollCap != null ? { of: 'leagueAverage', times: m.payrollCap } : { of: 'club', times: m.money?.payroll ?? 1 },
    support: m.money?.support ?? 1,
    trust: club.champion ? 60 : club.rank > clubs.length * 0.7 ? 45 : 50,
    grace: m.grace ?? 0,
    trustLoss: m.trustLoss ?? 1,
    rankGoal: Math.max(1, Math.min(clubs.length, club.rank - 1)),
    facilities,
  };
}

/** What a scored season gave (the engine fills it from the standings, the postseason and the gate). */
export interface SeasonRecord {
  year: number;
  rank: number;
  /** Rank in the club's own league (NPB Central/Pacific, MLB AL/NL); the whole league when there is one. */
  leagueRank: number;
  wins: number;
  postseason: boolean;
  seriesWon: number;
  final: boolean;
  title: boolean;
  division: boolean;
  crowdAvg: number;
  /** Regulars (enough games) who began on the development roster. */
  homegrown: number;
  ownPark: boolean;
  /** The rival dynasty's title streak at season end (rivalStreak scenarios). */
  rivalStreak?: number;
  employed: boolean;
}

/** Is this goal met by the seasons so far? `seasons` are the scored ones, in order. */
export function goalMet(g: Goal, seasons: readonly SeasonRecord[]): boolean {
  const first = (n: number) => seasons.slice(0, n);
  const count = (n: number, f: (s: SeasonRecord) => boolean) => first(n).filter(f).length;
  switch (g.kind) {
    case 'postseason': return count(g.within, (s) => s.postseason) >= (g.times ?? 1);
    case 'postseasonStreak': return seasons.length >= g.seasons && first(g.seasons).every((s) => s.postseason);
    case 'seriesWin': return count(g.within, (s) => s.seriesWon > 0) >= 1;
    case 'final': return count(g.within, (s) => s.final) >= (g.times ?? 1);
    case 'pennant': return count(g.within, (s) => s.leagueRank === 1) >= (g.times ?? 1);
    case 'division': return count(g.within, (s) => s.division) >= 1;
    case 'title': return count(g.within, (s) => s.title) >= (g.times ?? 1);
    case 'topThree': return count(g.within, (s) => s.leagueRank <= 3) >= 1;
    case 'wins': return count(g.within, (s) => s.wins >= g.wins) >= 1;
    case 'crowd': return seasons.length > 0 && first(g.within).some((s) => s.crowdAvg >= seasons[0]!.crowdAvg * g.times);
    case 'crowdAvg': return first(g.within).some((s) => s.crowdAvg >= g.avg);
    case 'homegrown': return first(g.within).some((s) => s.homegrown >= g.count);
    case 'ownPark': return first(g.within).some((s) => s.ownPark);
    case 'endStreak': return seasons.some((s) => s.rivalStreak !== undefined && s.rivalStreak === 0) && !seasons.some((s) => (s.rivalStreak ?? 0) >= g.before);
    case 'employed': return seasons.length >= g.through && first(g.through).every((s) => s.employed);
  }
}

/** The longest window any goal of a tier looks at: once that many seasons are scored, the tier is decided. */
export const tierSpan = (goals: readonly Goal[]) => Math.max(...goals.map((g) => ('within' in g ? g.within : 'seasons' in g ? g.seasons : 'through' in g ? g.through : 'before' in g ? g.before : 0)));

/** The best medal earned so far (every goal of a tier met), or null. */
export function medalOf(medals: Medals, seasons: readonly SeasonRecord[]): Medal | null {
  for (const tier of ['gold', 'silver', 'bronze'] as const) if (medals[tier].every((g) => goalMet(g, seasons))) return tier;
  return null;
}

/** Decided: a medal can no longer improve (gold won, or every tier's window has passed), or the general manager was
    fired. The run then goes on as a free game, as scenarios.ts does. */
export function decided(medals: Medals, seasons: readonly SeasonRecord[]): { done: boolean; medal: Medal | null } {
  const medal = medalOf(medals, seasons);
  const fired = seasons.some((s) => !s.employed);
  const span = Math.max(tierSpan(medals.gold), tierSpan(medals.silver), tierSpan(medals.bronze));
  return { done: medal === 'gold' || fired || seasons.length >= span, medal: fired ? null : medal };
}
