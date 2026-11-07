/* League board agendas for the new NPB and MLB profiles (docs/LEAGUE-BOARD-PLAN.md, the user's request): the local
   motions each league's owners can vote on, the years they can come up, which clubs lean for or against them, and
   the pure checks the board needs (who votes, what carries, the bargaining years, the CB and PPI picks).

   Data and pure functions only: no league state, no random numbers drawn here (a split that needs one takes the
   engine's draw), so the KBO board (league/board.ts) and its random stream are untouched. The engine wires these
   into the profile's board in the league-profile branch (B-steps in docs/LEAGUE-BOARD-HANDOFF.md).

   Shown names come from `port.content.lboard.<id>.name` / `.desc`; a motion for one side of the league says
   `{league}`, filled with the profile's (fictional) league name. Real league names are never written here. */
import { k, type MessageKey } from '../../i18n/index';

export type BoardLeague = 'npb' | 'mlb';
/** The two leagues inside each profile (ids only; the shown names are the profile's fictional ones). */
export type BoardSide = 'central' | 'pacific' | 'AL' | 'NL';

/** What makes a club vote one way. The engine decides which traits each club has, from its own facts. */
export type Trait =
  | 'rich'
  | 'small'
  | 'top'
  | 'bottom'
  | 'middle'
  | 'popular'
  | 'hitting'
  | 'pitchingHurt'
  | 'tradition'
  | 'prospects'
  | 'deep'
  | 'benchHeavy'
  | 'lostProspect'
  | 'foreignHeavy'
  | 'development'
  | 'regional'
  | 'overCap'
  | 'lowPayroll'
  | 'framingWeak'
  | 'framingStrong'
  | 'gateMinded'
  | 'tired'
  | 'serviceDelay'
  | 'overlapMarket';

/** Why the committee puts a motion (the engine measures each; a strong cause pulls every club's vote). */
export type Cause =
  | 'pitcherBatInjury'
  | 'interleagueGap'
  | 'amateurConcentration'
  | 'richRepeat'
  | 'bottomRepeat'
  | 'amateurAbroad'
  | 'postingRefused'
  | 'unionMotion'
  | 'foreignReliance'
  | 'developmentStarters'
  | 'benchVeterans'
  | 'raceOverEarly'
  | 'gateGap'
  | 'manyExtras'
  | 'bigCuts'
  | 'farmShort'
  | 'leagueGrowth'
  | 'smallMarketDrought'
  | 'prospectsHeld'
  | 'unsignedPicks'
  | 'internationalConcentration'
  | 'qoUnsigned'
  | 'lowPayrollClubs'
  | 'overCapClubs'
  | 'bargaining'
  | 'bonusConcentration'
  | 'salaryDisputes'
  | 'revenueDrop'
  | 'longGames'
  | 'umpireDisputes'
  | 'pitcherOveruse'
  | 'injuryRise'
  | 'expansionPressure'
  | 'draftDebate';

/** The value an item has by default in a year: the first matching span, else `default` ('profile': the profile's
    own rule for that year, which the engine reads). */
export interface Span {
  from?: number;
  until?: number;
  value: number;
}

export interface AgendaItem {
  id: string;
  league: BoardLeague;
  /** The values a motion may set, in order. */
  values: readonly number[];
  default: number | 'profile';
  /** The real history as default values by year (a game's start year picks one; the board may change it later). */
  history?: readonly Span[];
  /** The years the item can be on the agenda at all (outside them it never comes up). */
  window?: { from?: number; until?: number };
  /** Bargaining item: only in a bargaining year, and the players' association must agree after the owners. */
  cba?: true;
  /** Only this side's clubs vote. */
  side?: BoardSide;
  for: readonly Trait[];
  against: readonly Trait[];
  cause: Cause;
}

const N = (id: string, values: readonly number[], def: AgendaItem['default'], rest: Omit<AgendaItem, 'id' | 'league' | 'values' | 'default'>): AgendaItem => ({ id, league: 'npb', values, default: def, ...rest });
const M = (id: string, values: readonly number[], def: AgendaItem['default'], rest: Omit<AgendaItem, 'id' | 'league' | 'values' | 'default'>): AgendaItem => ({ id, league: 'mlb', values, default: def, ...rest });
const range = (lo: number, hi: number, step = 1) => Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => lo + i * step);

/** NPB: the executive committee puts them, the owners' meeting carries three quarters (a game assumption). */
export const NPB_AGENDA: readonly AgendaItem[] = [
  N('centralDH', [0, 1], 0, { side: 'central', history: [{ from: 2027, value: 1 }], window: { from: 1975 }, for: ['hitting', 'pitchingHurt'], against: ['tradition', 'popular'], cause: 'pitcherBatInjury' }),
  N('reverseNomination', [0, 1, 2], 0, { history: [{ from: 1993, until: 2006, value: 2 }], window: { from: 1990 }, for: ['rich'], against: ['bottom', 'small'], cause: 'amateurConcentration' }),
  N('draftMethod', [0, 1], 0, { window: { from: 1965 }, for: ['bottom'], against: ['popular'], cause: 'bottomRepeat' }),
  N('amateurOverseasBan', [0, 1, 2, 3], 0, { history: [{ from: 2008, until: 2020, value: 3 }], window: { from: 2000 }, for: ['lostProspect'], against: [], cause: 'amateurAbroad' }),
  N('postingSeasons', range(6, 9), 'profile', { window: { from: 1998 }, for: ['small'], against: ['top'], cause: 'postingRefused' }),
  N('faDomestic', [0, ...range(7, 9)], 8, { history: [{ until: 1992, value: 0 }], window: { from: 1990 }, for: [], against: ['bottom'], cause: 'unionMotion' }),
  N('faOverseas', [0, ...range(8, 10)], 9, { history: [{ until: 1992, value: 0 }], window: { from: 1990 }, for: [], against: ['bottom'], cause: 'unionMotion' }),
  N('foreignActive', range(3, 6), 'profile', { for: ['bottom', 'foreignHeavy'], against: ['development'], cause: 'foreignReliance' }),
  N('developmentRoster', [0, 30, 40, 50, 60], 'profile', { history: [{ until: 2004, value: 0 }], window: { from: 2003 }, for: ['rich'], against: ['small'], cause: 'developmentStarters' }),
  N('activeDraft', [0, 1], 1, { history: [{ until: 2021, value: 0 }], window: { from: 2015 }, for: ['benchHeavy'], against: ['deep'], cause: 'benchVeterans' }),
  N('climax', [0, 1], 1, { history: [{ until: 2006, value: 0 }], window: { from: 2000 }, for: ['middle'], against: ['top'], cause: 'raceOverEarly' }),
  N('interleague', [0, 18, 24, 36], 18, { history: [{ until: 2004, value: 0 }, { from: 2005, until: 2006, value: 36 }, { from: 2007, until: 2014, value: 24 }], window: { from: 2000 }, for: ['gateMinded'], against: ['popular'], cause: 'gateGap' }),
  N('extras', [0, 1], 0, { for: ['tired'], against: ['tradition'], cause: 'manyExtras' }),
  N('salaryReduction', [25, 30, 35, 40], 'profile', { for: [], against: ['bottom'], cause: 'bigCuts' }),
  N('farmExpansion', range(0, 4), 'profile', { window: { from: 2024 }, for: ['regional'], against: ['tired'], cause: 'farmShort' }),
  N('expansion', [0, 1], 0, { for: ['bottom'], against: ['popular'], cause: 'leagueGrowth' }),
];

/** MLB: the owners carry three quarters (a game assumption); `cba` items only in a bargaining year, then the union. */
export const MLB_AGENDA: readonly AgendaItem[] = [
  M('cbRounds', [0, 1], 0, { window: { from: 2012 }, for: ['small', 'lowPayroll'], against: ['rich'], cause: 'smallMarketDrought' }),
  M('ppi', [0, 1], 0, { window: { from: 2022 }, cba: true, for: ['prospects'], against: ['serviceDelay'], cause: 'prospectsHeld' }),
  M('alDH', [0, 1], 0, { side: 'AL', history: [{ from: 1973, value: 1 }], window: { from: 1969, until: 2021 }, for: ['hitting', 'pitchingHurt'], against: ['tradition'], cause: 'pitcherBatInjury' }),
  M('universalDH', [0, 1], 1, { history: [{ until: 2021, value: 0 }], window: { from: 1973 }, cba: true, for: ['hitting', 'pitchingHurt'], against: ['tradition'], cause: 'pitcherBatInjury' }),
  M('amateurDraft', [0, 1], 1, { history: [{ until: 1964, value: 0 }], window: { from: 1958, until: 1966 }, for: ['bottom', 'small'], against: ['rich'], cause: 'bonusConcentration' }),
  M('draftRounds', range(5, 40, 5), 20, { window: { from: 1966 }, cba: true, for: ['bottom'], against: [], cause: 'unsignedPicks' }),
  M('lottery', [0, ...range(3, 10)], 6, { history: [{ until: 2022, value: 0 }], window: { from: 2015 }, cba: true, for: ['middle'], against: ['bottom'], cause: 'bottomRepeat' }),
  M('internationalDraft', [0, 1], 0, { window: { from: 2017 }, cba: true, for: ['small'], against: [], cause: 'internationalConcentration' }),
  M('qualifyingOffer', [0, 1], 1, { history: [{ until: 2011, value: 0 }], window: { from: 2006 }, cba: true, for: ['small'], against: [], cause: 'qoUnsigned' }),
  M('salaryFloor', [0, 50, 55, 60, 65, 70], 0, { window: { from: 1990 }, cba: true, for: ['rich'], against: ['lowPayroll'], cause: 'lowPayrollClubs' }),
  M('cap', range(80, 130, 10), 100, { window: { from: 1997 }, cba: true, for: ['rich', 'overCap'], against: ['small'], cause: 'overCapClubs' }),
  M('faSeasons', [5, 6, 7], 6, { window: { from: 1976 }, cba: true, for: [], against: ['bottom'], cause: 'bargaining' }),
  M('bonusBaby', [0, 1], 0, { history: [{ from: 1947, until: 1965, value: 1 }], window: { from: 1946, until: 1966 }, for: ['bottom', 'small'], against: ['rich'], cause: 'bonusConcentration' }),
  M('reserveClause', [0, 1], 0, { history: [{ until: 1975, value: 1 }], window: { until: 1977 }, cba: true, for: [], against: [], cause: 'salaryDisputes' }),
  M('postseason', [2, 4, 8, 10, 12, 14], 12, { history: [{ until: 1968, value: 2 }, { from: 1969, until: 1993, value: 4 }, { from: 1994, until: 2011, value: 8 }, { from: 2012, until: 2021, value: 10 }], for: ['middle'], against: ['top'], cause: 'revenueDrop' }),
  M('ghostRunner', [0, 1], 1, { history: [{ until: 2019, value: 0 }], window: { from: 2015 }, for: ['tired'], against: ['tradition'], cause: 'manyExtras' }),
  M('pitchClock', [0, 1], 1, { history: [{ until: 2022, value: 0 }], window: { from: 2015 }, for: ['gateMinded'], against: ['tradition'], cause: 'longGames' }),
  M('shiftBan', [0, 1], 1, { history: [{ until: 2022, value: 0 }], window: { from: 2015 }, for: ['gateMinded', 'hitting'], against: [], cause: 'longGames' }),
  M('abs', [0, 1, 2], 'profile', { window: { from: 2020 }, for: ['framingWeak'], against: ['framingStrong'], cause: 'umpireDisputes' }),
  M('rosterLimit', range(25, 28), 26, { history: [{ until: 2019, value: 25 }], cba: true, for: ['pitchingHurt'], against: ['lowPayroll'], cause: 'pitcherOveruse' }),
  M('games', [154, 158, 162], 162, { history: [{ until: 1960, value: 154 }], cba: true, for: ['tired'], against: ['gateMinded'], cause: 'injuryRise' }),
  M('expansion', [0, 1], 0, { for: ['bottom'], against: ['overlapMarket'], cause: 'expansionPressure' }),
];

export const AGENDA: Record<BoardLeague, readonly AgendaItem[]> = { npb: NPB_AGENDA, mlb: MLB_AGENDA };

/** Three quarters of the voting clubs, rounded up (both leagues; a game assumption). */
export const PASS: Record<BoardLeague, number> = { npb: 0.75, mlb: 0.75 };

/** A bargaining agreement runs five years; the first bargaining winter is the game's first. */
export const CBA_YEARS = 5;

export function itemOf(league: BoardLeague, id: string): AgendaItem | undefined {
  return AGENDA[league].find((i) => i.id === id);
}

const inSpan = (y: number, s: { from?: number; until?: number }) => (s.from == null || y >= s.from) && (s.until == null || y <= s.until);

/** The item's value by default in `year` ('profile': read the profile's rule). */
export function defaultFor(item: AgendaItem, year: number): number | 'profile' {
  return item.history?.find((s) => inSpan(year, s))?.value ?? item.default;
}

/** Can the item be on the agenda in this winter (the winter before season `year`)? */
export function inWindow(item: AgendaItem, year: number): boolean {
  return !item.window || inSpan(year, item.window);
}

export function isBargainingYear(year: number, firstYear: number): boolean {
  return year >= firstYear && (year - firstYear) % CBA_YEARS === 0;
}

/** The items that may come up this winter: in their window, and the bargaining ones only in a bargaining year. */
export function agendaFor(league: BoardLeague, year: number, firstYear: number): AgendaItem[] {
  const bargaining = isBargainingYear(year, firstYear);
  return AGENDA[league].filter((i) => inWindow(i, year) && (!i.cba || bargaining));
}

/** The clubs that vote on an item (a one-side item: that side's clubs only). Order kept. */
export function votersFor<T extends { id: string; side: BoardSide }>(item: AgendaItem, clubs: readonly T[]): T[] {
  return item.side ? clubs.filter((c) => c.side === item.side) : [...clubs];
}

/** The yes votes a motion needs among `voters` clubs. */
export function needed(league: BoardLeague, voters: number): number {
  return Math.ceil(voters * PASS[league] - 1e-9);
}

/** Does it carry? A bargaining item needs the union too (null: not asked yet). */
export function carries(item: AgendaItem, yes: number, voters: number, unionAgrees: boolean | null = null): boolean {
  if (yes < needed(item.league, voters)) return false;
  return !item.cba || unionAgrees === true;
}

/** A club's lean before the cause and chance: +1 per matching `for` trait, -1 per `against`, turned when the
    motion would lower the value (a club for a thing is against taking it away). */
export function leanOf(item: AgendaItem, traits: ReadonlySet<Trait>, up: boolean): number {
  const v = item.for.filter((t) => traits.has(t)).length - item.against.filter((t) => traits.has(t)).length;
  return up ? v : -v;
}

/** The next value up or down from `now` (null at the end of the range). */
export function stepFrom(item: AgendaItem, now: number, up: boolean): number | null {
  // `values` are ascending (a test keeps them so).
  return (up ? item.values.find((v) => v > now) : [...item.values].reverse().find((v) => v < now)) ?? null;
}

export const nameKey = (item: AgendaItem) => `port.content.lboard.${item.league}.${item.id}.name` as MessageKey;
export const descKey = (item: AgendaItem) => `port.content.lboard.${item.league}.${item.id}.desc` as MessageKey;

/* ---- CB rounds and PPI picks (when carried; LEAGUE-BOARD-PLAN §4) ---- */

export interface CbClub {
  id: string;
  /** Market size and revenue (any unit; only the order matters). */
  market: number;
  revenue: number;
}

/** The clubs a competitive-balance round is for: the ten smallest markets and the ten lowest revenues, once each.
    Ties go to the lower id. */
export function cbEligible(clubs: readonly CbClub[], n = 10): string[] {
  const low = (f: (c: CbClub) => number) => [...clubs].sort((a, b) => f(a) - f(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, n).map((c) => c.id);
  return [...new Set([...low((c) => c.market), ...low((c) => c.revenue)])].sort();
}

/** Split the CB clubs into round A (after the first round) and B (after the second): half each, A gets the odd one.
    `draw(n)` is the engine's draw from `mlb:cbRounds:<year>` (an integer in [0, n)); the order of draws is fixed. */
export function cbSplit(eligible: readonly string[], draw: (n: number) => number): { a: string[]; b: string[] } {
  const pool = [...eligible].sort();
  const order: string[] = [];
  while (pool.length) order.push(pool.splice(draw(pool.length), 1)[0]!);
  const half = Math.ceil(order.length / 2);
  return { a: order.slice(0, half), b: order.slice(half) };
}

export interface PpiCandidate {
  playerId: string;
  clubId: string;
  /** The club's preseason prospect rank (1 = best; the game's own list). */
  prospectRank: number;
  onOpeningRoster: boolean;
  /** Earned a full year of service in that season. */
  fullService: boolean;
  rookieOfYearRank: number | null;
  mvpRank: number | null;
  cyYoungRank: number | null;
}

/** The clubs that earn a PPI pick after the next draft's first round, one per player who qualifies, in player order. */
export function ppiPicks(candidates: readonly PpiCandidate[]): { clubId: string; playerId: string }[] {
  const top3 = (r: number | null) => r != null && r <= 3;
  return candidates
    .filter((c) => c.prospectRank <= 3 && c.onOpeningRoster && c.fullService && (c.rookieOfYearRank === 1 || top3(c.mvpRank) || top3(c.cyYoungRank)))
    .map((c) => ({ clubId: c.clubId, playerId: c.playerId }))
    .sort((x, y) => (x.playerId < y.playerId ? -1 : x.playerId > y.playerId ? 1 : 0));
}

/** The motion's shown name (for code that has no `t` handy). */
export const agendaName = (item: AgendaItem) => k(nameKey(item));
