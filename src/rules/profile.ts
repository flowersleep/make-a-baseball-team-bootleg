import type { LeagueWeatherPolicy } from './weather';
import type { LeagueUmpiringPolicy } from './umpiring';
import type { LeagueBoardPolicy } from './board';
import type { LeaguePostingMarketPolicy } from './posting-market';
import type { LeagueTravelPolicy } from './travel';
import type { LeagueCalendarPolicy } from './calendar';
import type { LeagueWaiverPolicy } from './waivers';
import type { LeagueNationalPolicy } from './national';
import type { LeagueStandingsPolicy } from './standings';
import type { LeagueEconomyPolicy } from './economy';
import type { LeagueFoundingPolicy } from './founding';
import type { LeagueContractPolicy } from './contracts';
import type { LeagueMajorRosterPolicy, LeagueCompetitiveBalanceTaxPolicy } from './profiles/mlb-rules';
import type { LeagueServiceArbitrationPolicy } from './profiles/mlb-contracts';
import type { LeagueRegistrationPolicy } from './registration';
import type { LeagueDraftPolicy } from './draft';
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
   terms, the schedule shapes. KBO is enabled by default; unfinished profiles are available only through a build flag.

   Which profile is in force is part of the league's context, set with its calendar (era.ts `setEra`, from the
   league's `league` field; the KBO when missing, so every existing save and the golden file stay as they are).
   Read the rules through `rules()` at the moment they are used, never into a module-level constant: a constant
   would keep the first league's numbers after another league is loaded. */
import type { YearRules } from './history';
import type { LeagueCurrency } from './currency';
import { leagueId, profileBoardContext, profileBoardRevision, setBoardPolicyReader } from '../league/era';
import { applyProfileBoardRules } from './profile-board-effects';
import type { ELEVEN_CLUB_SCHEDULE, TWELVE_CLUB_SCHEDULE } from './kbo2026';
import type { LeagueRules, ExpansionTerms } from './types';
export type { LeagueRules, ExpansionTerms } from './types';
import { KBO_PROFILE } from './profiles/kbo';
import { NPB_PROFILE } from './profiles/npb';
import { MLB_PROFILE } from './profiles/mlb';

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

import type { ScenarioId } from '../league/scenarios';

export interface LeagueProfile {
  scenarios: readonly ScenarioId[];
  scenarioSalary: number;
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
  /** Explicit null disables weather; no numeric fallback to another league. */
  weather: LeagueWeatherPolicy | null;
  names: LeagueNames;
  farm: LeagueFarm;
  national?: LeagueNationalPolicy;
  features: LeagueFeatures;
  featureYears: Readonly<Record<Feature, number>>;
  /** Features absent from this league, independently of the historical calendar. */
  disabledFeatures?: readonly Feature[];
  engine: EngineCalibration;
  umpiring?: LeagueUmpiringPolicy;
  expansion: ExpansionTerms;
  founding?: LeagueFoundingPolicy;
  board?: LeagueBoardPolicy;
  postingMarket?: LeaguePostingMarketPolicy;
  calendar?: LeagueCalendarPolicy;
  waivers?: LeagueWaiverPolicy;
  economy?: LeagueEconomyPolicy;
  travel?: LeagueTravelPolicy;
  contracts?: LeagueContractPolicy;
  majorRoster?: LeagueMajorRosterPolicy;
  serviceArbitration?: LeagueServiceArbitrationPolicy;
  competitiveBalanceTax?: LeagueCompetitiveBalanceTaxPolicy;
  registration?: LeagueRegistrationPolicy;
  draftPolicy?: LeagueDraftPolicy;
  standings?: LeagueStandingsPolicy;
  postseason: ProfilePostseason;
  game: (context: GameRuleContext) => LeagueGameRules;
  schedules: {
    plan: SchedulePlan;
    eleven?: Widen<typeof ELEVEN_CLUB_SCHEDULE>;
    twelve?: Widen<typeof TWELVE_CLUB_SCHEDULE>;
  };
}

const PROFILES: Partial<Record<LeagueId, LeagueProfile>> = { kbo: KBO_PROFILE };
const DEVELOPMENT_PROFILES: Partial<Record<LeagueId, LeagueProfile>> = { npb: NPB_PROFILE, mlb: MLB_PROFILE };
let enabledBuild: { flag: string; ids: readonly string[] } | undefined;

/** Build-time opt-in while a profile is being integrated. Saves cannot enable a profile. */
function builtProfile(id: LeagueId): LeagueProfile | undefined {
  if (PROFILES[id]) return PROFILES[id];
  const flag = String(import.meta.env.VITE_LEAGUES ?? '');
  if (enabledBuild?.flag !== flag) enabledBuild = { flag, ids: flag.split(',').map(value => value.trim()) };
  return enabledBuild.ids.includes(id) ? DEVELOPMENT_PROFILES[id] : undefined;
}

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
export const availableLeagues = (): LeagueId[] => LEAGUE_IDS.filter((id) => builtProfile(id));

/** A league's profile; a league this build cannot play is an error, never a silent fallback to the KBO. */
export function baseProfileOf(id: LeagueId = 'kbo'): LeagueProfile {
  const p = builtProfile(id);
  if (!p) throw new Error(`League profile not available: ${id}`);
  if (p.contracts?.requiredSalaryModel === 'service-grade' &&
      (p.serviceArbitration?.model !== 'service-grade' || typeof p.serviceArbitration.quote !== 'function' ||
       typeof p.serviceArbitration.marketSalary !== 'function' || typeof p.serviceArbitration.contractYears !== 'function'))
    throw new Error('Profile requires explicit service-time salary callbacks');
  return p;
}

let boardView: { base: LeagueProfile; revision: number; view: LeagueProfile } | undefined;
/** Reuse a transient rule view for an action/era; no per-pitch allocation. */
export function profileOf(id: LeagueId = 'kbo'): LeagueProfile {
  // Profile modules are trusted rule definitions. Reuse their checked view
  // within the same action/era, and invalidate on context or registration change.
  // Keep the legacy KBO reader exactly on its existing path.
  if (id !== 'kbo' && id === leagueId() && boardView?.revision === profileBoardRevision() &&
      boardView.base === builtProfile(id)) return boardView.view;
  const base = baseProfileOf(id);
  if (id === 'kbo' || id !== leagueId() || !base.board?.agenda) return base;
  const revision = profileBoardRevision();
  if (boardView?.base === base && boardView.revision === revision) return boardView.view;
  const context = profileBoardContext();
  const view = applyProfileBoardRules(base, context.changes, context.season);
  boardView = { base, revision, view };
  return view;
}

/** The profile of the league in force (era.ts). */
export const leagueProfile = () => profileOf(leagueId());
/** Manual rule editing and automatic board votes require an explicitly supported profile policy. */
export const boardRulesAvailable = (from?: { league?: LeagueId }): boolean =>
  (from?.league ?? (from ? 'kbo' : leagueId())) === 'kbo' &&
  (from ? profileOf(from.league ?? 'kbo') : leagueProfile()).board?.ruleChanges === true;
// era owns the saved context and has no runtime import of profile.ts. The lazy reader avoids that cycle
// while also observing scoped test profiles and switching loaded games without a cached capability.
setBoardPolicyReader((id) => id === 'kbo' && baseProfileOf(id).board?.ruleChanges === true);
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
