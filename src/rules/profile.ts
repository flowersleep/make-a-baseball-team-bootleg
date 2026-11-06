import type { LeagueFarm } from './farm';
import type { LeagueTerms } from './terms';
import type { SchedulePlan } from './schedule';
import type { ProfilePostseason } from './postseason';
import type { GameRuleContext, LeagueGameRules } from './game';
import type { LeagueFeatures } from './features';
import type { EngineCalibration } from './engine';
import type { Feature } from '../league/features';
import type { LeagueClubData, LeagueClubs } from './clubs';
import type { LeagueNames } from './names';
/* League profiles (the league-profile plan, steps 1-2). One game, several leagues: the founding, the seasons, the
   winters and the screens are the same; a profile carries what differs — the rules' numbers, the expansion
   terms, the schedule shapes. The KBO is the only profile so far (profiles/kbo.ts); NPB and MLB come next.

   Which profile is in force is part of the league's context, set with its calendar (era.ts `setEra`, from the
   league's `league` field; the KBO when missing, so every existing save and the golden file stay as they are).
   Read the rules through `rules()` at the moment they are used, never into a module-level constant: a constant
   would keep the first league's numbers after another league is loaded. */
import type { YearRules } from './history';
import type { LeagueCurrency } from './currency';
import { leagueId } from '../league/era';
import type { ELEVEN_CLUB_SCHEDULE, TWELVE_CLUB_SCHEDULE } from './kbo2026';
import type { LeagueRules, ExpansionTerms } from './types';
export type { LeagueRules, ExpansionTerms } from './types';
import { KBO_PROFILE } from './profiles/kbo';

export type LeagueId = 'kbo' | 'npb' | 'mlb';
export const LEAGUE_IDS: readonly LeagueId[] = ['kbo', 'npb', 'mlb'];

/** A literal type opened up so another league can hold its own values in the same shape: numbers, flags and texts
    of any value. Fixed-length tables (the A/B grade cut-offs, the levies by season) keep their length; open lists
    (the cap by year) stay open. */
export type Widen<T> = T extends number
  ? number
  : T extends boolean
    ? boolean
    : T extends string
      ? string
      : T extends object
        ? { readonly [K in keyof T]: Widen<T[K]> }
        : T;

export interface LeagueProfile {
  id: LeagueId;
  /** Saved with the league once a non-KBO league exists; bumped when the profile's numbers change results. */
  version: string;
  rules: LeagueRules;
  rulesOfYear: (year: number, history: boolean) => YearRules;
  money: {
    salaryCapFor: (calendarYear: number) => number;
    minimumSalaryFor: (calendarYear: number) => number;
    foreignNewCapUsd: () => number;
    foreignTotalCapUsd: () => number;
    foreignReplacements: () => number;
    postingSeasons: () => number;
  };
  currency: LeagueCurrency;
  terms: LeagueTerms;
  clubs: LeagueClubs;
  clubData: LeagueClubData;
  names: LeagueNames;
  farm: LeagueFarm;
  features: LeagueFeatures;
  featureYears: Readonly<Record<Feature, number>>;
  engine: EngineCalibration;
  expansion: ExpansionTerms;
  postseason: ProfilePostseason;
  game: (context: GameRuleContext) => LeagueGameRules;
  schedules: {
    plan: SchedulePlan;
    eleven?: Widen<typeof ELEVEN_CLUB_SCHEDULE>;
    twelve?: Widen<typeof TWELVE_CLUB_SCHEDULE>;
  };
}

const PROFILES: Partial<Record<LeagueId, LeagueProfile>> = { kbo: KBO_PROFILE };

/** Scoped fixtures only: production builds cannot register runtime rule code from a save or a UI. */
export function registerProfileForTest(profile: LeagueProfile): () => void {
  if (!import.meta.env?.VITEST) throw new Error('Profile registration is only available in tests');
  const previous = PROFILES[profile.id];
  PROFILES[profile.id] = profile;
  return () => {
    if (PROFILES[profile.id] !== profile) throw new Error('Restore test profiles in reverse registration order');
    if (previous) PROFILES[profile.id] = previous;
    else delete PROFILES[profile.id];
  };
}


export const isLeagueId = (x: unknown): x is LeagueId => typeof x === 'string' && (LEAGUE_IDS as readonly string[]).includes(x);
/** Leagues this build can play. */
export const availableLeagues = (): LeagueId[] => LEAGUE_IDS.filter((id) => PROFILES[id]);

/** A league's profile; a league this build cannot play is an error, never a silent fallback to the KBO. */
export function profileOf(id: LeagueId = 'kbo'): LeagueProfile {
  const p = PROFILES[id];
  if (!p) throw new Error(`League profile not available: ${id}`);
  return p;
}

/** The profile of the league in force (era.ts). */
export const leagueProfile = () => profileOf(leagueId());
/** The rules' numbers of the league in force. */
export const rules = () => leagueProfile().rules;
/** The expansion club's terms in the league in force. */
export const expansionTerms = () => leagueProfile().expansion;
/** The schedule shapes of the league in force. */
export const scheduleShapes = () => leagueProfile().schedules;

/** Year/board-aware values are dispatched at use time, just like rules(). */
export const salaryCapFor = (year: number) => rules().salaryCap ? leagueProfile().money.salaryCapFor(year) : Infinity;
export const minimumSalaryFor = (year: number) => leagueProfile().money.minimumSalaryFor(year);
export const foreignNewCapUsd = () => rules().foreign ? leagueProfile().money.foreignNewCapUsd() : Infinity;
export const foreignTotalCapUsd = () => rules().foreign ? leagueProfile().money.foreignTotalCapUsd() : Infinity;
export const foreignReplacements = () => rules().foreign ? leagueProfile().money.foreignReplacements() : 0;
export const postingSeasons = () => rules().posting ? leagueProfile().money.postingSeasons() : Infinity;
export const futuresGamesFor = (year: number) => {
  const levels = leagueProfile().farm.levels;
  if (levels.length !== 1) throw new Error('This build supports exactly one playing farm level');
  return levels[0]!.gamesForYear(year);
};
export const currency = () => leagueProfile().currency;

export const leagueFeatures = () => leagueProfile().features;
