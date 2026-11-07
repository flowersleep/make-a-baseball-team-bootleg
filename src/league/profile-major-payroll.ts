import { validProfileCivilDate as validDate } from './profile-civil-date';
import { createT0MinorPayrollCalendar, salaryT0MinorPlayer, type T0MinorPayrollCalendar, type T0MinorSeasonDates } from '../leagues/us/minor-payroll-calendar';
import { MLB_MINOR_PAY } from '../rules/profiles/mlb-contracts';
import type { Player, PlayerId, TeamId } from '../model/types';
import type { LeagueState } from './state';
import { profileOf } from '../rules/profile';
import { profileContractAnnual, type ProfileContractTerm } from './profile-contract-term';
import { createMajorOwnershipIndex } from './profile-major-ownership';
import { inMajorDayScope } from './profile-ownership-scope';

export type ProfileMinorLevel = keyof typeof MLB_MINOR_PAY.championshipWeekly;
export interface ProfileMinorPayroll {
  level: ProfileMinorLevel;
  firstSignedOn: string;
  firstSignedBasis: 'historical-S15' | 'recorded' | 'R1-history';
}
/** Native 1,000-USD contract facts. The regular contract salary rows hold major annual rates
 * for a major contract and calendar-based minor annual projections for a minor contract. */
export interface ProfileMajorContractTerms {
  kind: 'major' | 'minor';
  signedOn: string;
  majorSalaryGuaranteed: boolean;
  minorAnnualMinimum: number;
  minorWeekly: number;
  basis: 'C1-T1-C2' | 'negotiated' | 'R1';
  /** Required by the current service-contract profile; absent only in unsupported legacy snapshots. */
  term?: ProfileContractTerm;
}
export interface ProfileMajorPayCalendar {
  year: number;
  majorOpening: string;
  majorClosing: string;
  minor: T0MinorPayrollCalendar;
  basis: 'approved-D1-template' | 'recorded-schedule';
}
export interface ProfilePayBounds {
  majorOpening: string;
  majorClosing: string;
  minor: Record<ProfileMinorLevel, T0MinorSeasonDates>;
}
const dayCount = (from: string, through: string) => Math.round((Date.parse(through) - Date.parse(from)) / 86_400_000) + 1;
const nativeCents = (amount: number) => Math.round(amount * 100_000) / 100_000;

/** Approved D1 month/day template, used as a forecast when real scheduled bounds are unavailable.
 * The non-playing lower groups retain their T0 paid calendars; no lower-level games are created.
 * Supplying observed schedule bounds keeps the actual paid denominator distinct from this forecast. */
export function createProfileMajorPayCalendar(year: number, actual?: ProfilePayBounds): ProfileMajorPayCalendar {
  if (!Number.isSafeInteger(year) || year < 1000 || year > 9999) throw new Error('Invalid payroll year');
  const bounds: ProfilePayBounds = actual ?? {
    majorOpening: `${year}-03-26`, majorClosing: `${year}-09-27`,
    minor: {
      AAA: { opening: `${year}-04-01`, lastGame: `${year}-09-20` },
      AA: { opening: `${year}-04-01`, lastGame: `${year}-09-20` },
      'High-A': { opening: `${year}-04-01`, lastGame: `${year}-09-20` },
      A: { opening: `${year}-04-01`, lastGame: `${year}-09-20` },
      Rookie: { opening: `${year}-06-01`, lastGame: `${year}-08-31` },
    },
  };
  if (!validDate(bounds.majorOpening) || !validDate(bounds.majorClosing) || bounds.majorOpening > bounds.majorClosing || !bounds.majorClosing.startsWith(`${year}-`)) throw new Error('Invalid major payroll bounds');
  return { year, majorOpening: bounds.majorOpening, majorClosing: bounds.majorClosing, minor: createT0MinorPayrollCalendar(year, bounds.majorOpening, bounds.minor), basis: actual ? 'recorded-schedule' : 'approved-D1-template' };
}

const fixedPayCalendars = new Map<number, ProfileMajorPayCalendar>();
const immutablePayCalendars = new WeakSet<ProfileMajorPayCalendar>();
function freezeCalendar(value: object): void {
  for (const child of Object.values(value)) if (child && typeof child === 'object') freezeCalendar(child);
  Object.freeze(value);
}
export function profileFixedMajorPayCalendar(year: number): ProfileMajorPayCalendar {
  let calendar = fixedPayCalendars.get(year);
  if (!calendar) {
    calendar = createProfileMajorPayCalendar(year);
    freezeCalendar(calendar);
    immutablePayCalendars.add(calendar);
    fixedPayCalendars.set(year, calendar);
  }
  return calendar;
}

const minorProjections = new WeakMap<ProfileMajorPayCalendar, Map<string, { amount: number; days: number }>>();

/** A budget projection, never a payment or a service-time award. Salary starts at the known signing
 * date; a missing date is a missing fact, not permission to assume January 1 or 52 paid weeks. */
export function profileMinorPayProjection(metadata: ProfileMinorPayroll, year: number, calendar = profileFixedMajorPayCalendar(year), weeklyGuarantee = 0) {
  if (!metadata || !validDate(metadata.firstSignedOn) || !Object.hasOwn(MLB_MINOR_PAY.championshipWeekly, metadata.level) || calendar.year !== year || !Number.isFinite(weeklyGuarantee) || weeklyGuarantee < 0) throw new Error('Incomplete minor payroll projection');
  const weeklyUSD = Math.round(weeklyGuarantee * 1_000);
  const fixed = fixedPayCalendars.get(year) === calendar;
  let cache = fixed ? minorProjections.get(calendar) : undefined;
  if (fixed && !cache) { cache = new Map(); minorProjections.set(calendar, cache); }
  const key = `${metadata.firstSignedOn}:${metadata.level}:${weeklyUSD}`;
  let result = cache?.get(key);
  if (!result) {
    const receipt = salaryT0MinorPlayer(calendar.minor, metadata.firstSignedOn, metadata.level, 'minor', weeklyUSD);
    result = { amount: receipt.usd / 1_000, days: receipt.days };
    cache?.set(key, result);
  }
  return { ...result, calendarBasis: calendar.basis, basis: 'projection' as const };
}

export interface ProfilePayrollAssignment {
  teamId: string;
  level: ProfileMinorLevel | 'major' | 'reserve';
  firstSignedOn: string;
  contractKind: 'major' | 'minor';
  majorAnnual: number;
  minorAnnual: number;
  minorWeekly: number;
  majorSalaryGuaranteed: boolean;
  employment: 'active' | 'injured' | 'training' | 'contractOnly' | 'unpaid';
}
export interface ProfilePayrollInterval extends ProfilePayrollAssignment { from: string; through: string }

const payrollEmployment = new Set(['active', 'injured', 'training', 'contractOnly', 'unpaid']);
type MinorPayPeriod = ProfileMajorPayCalendar['minor']['levels'][ProfileMinorLevel]['periods'][number];

export function profileMajorPayDayContext(date: string, calendar: ProfileMajorPayCalendar) {
  if (!validDate(date) || !date.startsWith(`${calendar.year}-`)) throw new Error('Invalid payroll assignment');
  const minor = new Map<ProfileMinorLevel, { denominator: number; inSeason: boolean; period?: MinorPayPeriod }>();
  const validatedSigningDates = new Map<string, boolean>();
  for (const level of Object.keys(MLB_MINOR_PAY.championshipWeekly) as ProfileMinorLevel[]) {
    const row = calendar.minor.levels[level];
    minor.set(level, {
      denominator: dayCount(row.paidSeasonOpening, row.paidSeasonClosing),
      inSeason: date >= row.paidSeasonOpening && date <= row.paidSeasonClosing,
      period: row.periods.find(period => date >= period.from && date <= period.through),
    });
  }
  return {
    date, calendar, minor, majorDays: dayCount(calendar.majorOpening, calendar.majorClosing),
    majorPeriod: date >= calendar.majorOpening && date <= calendar.majorClosing,
    validSigningDate(value: string) {
      const cached = validatedSigningDates.get(value);
      if (cached !== undefined) return cached;
      const valid = validDate(value);
      validatedSigningDates.set(value, valid);
      return valid;
    },
  };
}

const stableDailyPay = new WeakMap<ProfilePayrollAssignment, {
  calendar: ProfileMajorPayCalendar; period?: MinorPayPeriod; majorPeriod: boolean; minorSeason?: boolean; signed: boolean; amount: number;
}>();
/** Frozen observations and the immutable fixed calendar can reuse the same period's daily
 * amount. Calendar/signing boundaries and all mutable/custom inputs use the ordinary calculator. */
export function observedProfileMajorDailyPay(row: ProfilePayrollAssignment, date: string, calendar: ProfileMajorPayCalendar,
  context: ReturnType<typeof profileMajorPayDayContext>): number {
  if (!immutablePayCalendars.has(calendar) || !Object.isFrozen(row)) return profileMajorDailyPay(row, date, calendar, context);
  const minor = context.minor.get(row.level as ProfileMinorLevel), signed = date >= row.firstSignedOn;
  const saved = stableDailyPay.get(row);
  if (saved && saved.calendar === calendar && context.calendar === calendar && context.date === date &&
      saved.period === minor?.period && saved.majorPeriod === context.majorPeriod && saved.minorSeason === minor?.inSeason && saved.signed === signed) return saved.amount;
  const amount = profileMajorDailyPay(row, date, calendar, context);
  stableDailyPay.set(row, { calendar, period: minor?.period, majorPeriod: context.majorPeriod, minorSeason: minor?.inSeason, signed, amount });
  return amount;
}

/** P-pay/T0 pure daily amount. Both salary denominators come from paid calendars, never 172 service days.
 * It is legal for this to be zero outside a paid period, but missing or invalid evidence throws. */
export function profileMajorDailyPay(row: ProfilePayrollAssignment, date: string, calendar: ProfileMajorPayCalendar,
  context?: ReturnType<typeof profileMajorPayDayContext>): number {
  if ((context ? context.calendar !== calendar || context.date !== date : !validDate(date) || !date.startsWith(`${calendar.year}-`)) ||
    !row.teamId || !(context ? context.validSigningDate(row.firstSignedOn) : validDate(row.firstSignedOn)) ||
    row.contractKind !== 'major' && row.contractKind !== 'minor' || !payrollEmployment.has(row.employment) ||
    ![row.majorAnnual, row.minorAnnual, row.minorWeekly].every(n => Number.isFinite(n) && n >= 0) || typeof row.majorSalaryGuaranteed !== 'boolean' ||
    row.level !== 'major' && row.level !== 'reserve' && !Object.hasOwn(MLB_MINOR_PAY.championshipWeekly, row.level)) throw new Error('Invalid payroll assignment');
  if (row.contractKind === 'minor' && (row.level === 'major' || row.level === 'reserve' || row.majorSalaryGuaranteed)) throw new Error('Minor contract cannot be paid as a major roster contract');
  if (row.contractKind === 'major' && (row.majorAnnual < 780 || row.minorAnnual < 63.6)) throw new Error('Major split salary is below the contractual minimum');
  if (date < row.firstSignedOn || row.employment === 'unpaid') return 0;
  const majorPeriod = context?.majorPeriod ?? (date >= calendar.majorOpening && date <= calendar.majorClosing);
  if (row.contractKind === 'major') {
    const majorDays = context?.majorDays ?? dayCount(calendar.majorOpening, calendar.majorClosing);
    if (row.majorSalaryGuaranteed || row.level === 'major') return majorPeriod ? row.majorAnnual / majorDays : 0;
    if (row.level === 'reserve') return majorPeriod ? row.minorAnnual / majorDays : 0;
    const period = calendar.minor.levels[row.level];
    const saved = context?.minor.get(row.level);
    const denominator = saved?.denominator ?? dayCount(period.paidSeasonOpening, period.paidSeasonClosing);
    const inSeason = saved?.inSeason ?? (date >= period.paidSeasonOpening && date <= period.paidSeasonClosing);
    return inSeason ? Math.max(row.minorAnnual, row.minorWeekly * denominator / 7) / denominator : 0;
  }
  const level = row.level as ProfileMinorLevel;
  const period = context ? context.minor.get(level)?.period : calendar.minor.levels[level].periods.find(p => date >= p.from && date <= p.through);
  if (!period) throw new Error('Minor pay date has no calendar period');
  const weekly = period.kind === 'championship' ? Math.max(MLB_MINOR_PAY.championshipWeekly[level], row.minorWeekly) : MLB_MINOR_PAY.trainingWeekly[period.kind];
  return weekly / 7;
}

/** Settlement of explicit dated intervals only; paid totals remain separate from future-contract projections.
 * Adjacent club changes split the obligation. Overlapping intervals cannot double-pay a player. */
export function settleProfilePayrollIntervals(rows: readonly ProfilePayrollInterval[], calendarFor: (teamId: string) => ProfileMajorPayCalendar) {
  const sorted = [...rows].sort((a, b) => a.from.localeCompare(b.from));
  const raw: Record<string, number> = {};
  for (let index = 0; index < sorted.length; index++) {
    const row = sorted[index]!;
    if (!validDate(row.from) || !validDate(row.through) || row.from > row.through || index > 0 && row.from <= sorted[index - 1]!.through) throw new Error('Overlapping or invalid payroll intervals');
    const calendar = calendarFor(row.teamId);
    for (let day = Date.parse(row.from); day <= Date.parse(row.through); day += 86_400_000) {
      const date = new Date(day).toISOString().slice(0, 10);
      raw[row.teamId] = (raw[row.teamId] ?? 0) + profileMajorDailyPay(row, date, calendar);
    }
  }
  const teams = Object.fromEntries(Object.entries(raw).map(([teamId, amount]) => [teamId, nativeCents(amount)]));
  return { teams, total: nativeCents(Object.values(teams).reduce((sum, amount) => sum + amount, 0)), basis: 'dated-payroll-intervals' as const };
}

/** M-budget projection, not a payroll settlement. Major annual commitments and minor costs are
 * intentionally separate: a guaranteed major salary is never counted twice as a minor salary.
 * The original accepted market budget reserves the full major annual rate of every major contract,
 * while a non-guaranteed lower assignment additionally reserves its contractual minor split rate. */
export function projectProfileMajorPayroll(s: LeagueState, teamId: TeamId, year: number, options: {
  without?: readonly PlayerId[];
  calendar?: ProfileMajorPayCalendar;
  quoteAnnual?: (player: Player) => number;
  signedTermsOnly?: boolean;
  /** Current players in original dictionary order, scoped to the caller's synchronous batch. */
  players?: readonly Player[];
} = {}) {
  if (!profileOf(s.league ?? 'kbo').serviceArbitration) return undefined;
  const calendar = options.calendar ?? profileFixedMajorPayCalendar(year);
  if (calendar.year !== year || !s.teams.some(team => team.id === teamId)) throw new Error('Invalid club payroll forecast');
  const excluded = new Set(options.without ?? []), active = new Set(s.rosters[teamId]?.active ?? []);
  const rows: { id: PlayerId; major: number; minor: number }[] = [];
  // Every club in a real day shares the same ownership snapshot. The set retains
  // dictionary insertion order, including owned players awaiting a roster decision.
  const ownership = !options.players && inMajorDayScope(s) ? createMajorOwnershipIndex(s) : undefined;
  const players = options.players ?? (ownership ? [...(ownership.byTeam.get(teamId) ?? [])].map(id => s.players[id]!) : Object.values(s.players));
  for (const p of players) {
    if (p.teamId !== teamId || p.status !== 'active' || excluded.has(p.id)) continue;
    const terms = p.contract?.major, metadata = p.profileMinorPayroll;
    if (!terms || !metadata) throw new Error('Payroll forecast requires explicit major/minor contract and paid-calendar metadata');
    const recorded = terms.kind === 'major' || options.signedTermsOnly ? profileContractAnnual(p.contract, year) : undefined;
    if (options.signedTermsOnly && recorded === undefined) continue;
    let major = 0, minor = 0;
    if (terms.kind === 'major') {
      const annual = recorded ?? options.quoteAnnual?.(p);
      if (annual === undefined || !Number.isFinite(annual) || annual < 0) throw new Error('Missing major contract annual rate');
      major = annual;
      if (!terms.majorSalaryGuaranteed && !active.has(p.id)) {
        const period = calendar.minor.levels[metadata.level];
        minor = Math.max(terms.minorAnnualMinimum, terms.minorWeekly * dayCount(period.paidSeasonOpening, period.paidSeasonClosing) / 7);
      }
    } else {
      const firstSignedOn = metadata.firstSignedOn > terms.signedOn ? metadata.firstSignedOn : terms.signedOn;
      minor = profileMinorPayProjection({ ...metadata, firstSignedOn }, year, calendar, terms.minorWeekly).amount;
    }
    rows.push({ id: p.id, major: nativeCents(major), minor: nativeCents(minor) });
  }
  return { year, teamId, major: nativeCents(rows.reduce((sum, row) => sum + row.major, 0)), minor: nativeCents(rows.reduce((sum, row) => sum + row.minor, 0)), rows, calendarBasis: calendar.basis, basis: 'contract-budget-projection' as const };
}
