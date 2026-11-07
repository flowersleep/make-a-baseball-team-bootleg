import { validProfileCivilDate as validDate } from './profile-civil-date';
import { invalidateMajorOwnership } from './profile-ownership-scope';
import type { Contract, Player, TeamId } from '../model/types';
import { leagueProfile, profileOf } from '../rules/profile';
import type { LeagueServiceArbitrationPolicy, ServiceContractQuote } from '../rules/profiles/mlb-contracts';
import type { LeagueState } from './state';
import { createProfileContractTerm, profileContractAnnual, profileContractTermProblem, requireProfileContractTerm, type ProfileContractTerm } from './profile-contract-term';
import { ageIn } from './players';
import { createProfileMajorPayCalendar, profileMinorPayProjection, type ProfileMajorContractTerms, type ProfileMajorPayCalendar, type ProfileMinorLevel, type ProfileMinorPayroll } from './profile-major-payroll';

/** Missing early history is one labelled estimate, not fabricated dated awards or pay receipts. */
export interface ProfileMajorService {
  estimatedBefore?: { year: number; serviceDays: number; arbitrationAwards: number; basis: 'bootstrap-estimate' };
  estimatedSeasons?: { year: number; days: number; basis: 'bootstrap-estimate' }[];
  arbitrationAwards: { season: number; annual: number; basis: 'actual' | 'bootstrap-estimate' }[];
  majorContractSeasons: number[];
  salaryPayments: { season: number; basePaid: number; basis: 'actual' | 'conservative-bootstrap' }[];
}
type ServicePlayer = Player & { profileMinorPayroll?: ProfileMinorPayroll; service: Player['service'] & { majorContractService?: ProfileMajorService } };
type MajorContract = Contract & { major?: ProfileMajorContractTerms };
const nonnegative = (n: number) => Number.isFinite(n) && n >= 0;
const integer = (n: number) => Number.isSafeInteger(n) && n >= 0;
const salary = (p: Player, year: number) => p.contract?.salaries.find(row => row.season === year)?.amount;
const policyFor = (s?: LeagueState) => (s ? profileOf(s.league ?? 'kbo') : leagueProfile()).serviceArbitration;

export function profileServiceDays(p: Player, policy: LeagueServiceArbitrationPolicy): number {
  const { creditedSeasons, carriedDays } = p.service;
  if (!integer(creditedSeasons) || !integer(carriedDays) || carriedDays >= policy.serviceDaysPerYear) throw new Error('Invalid profile service-day ledger');
  return creditedSeasons * policy.serviceDaysPerYear + carriedDays;
}

function newLedger(): ProfileMajorService {
  return { arbitrationAwards: [], majorContractSeasons: [], salaryPayments: [] };
}

/** Initial bootstrap boundary only. The caller supplies the season before real annual records begin.
 * This records the approved C1 estimate once; normal quote calls never create or advance it. */
export function initializeProfileServiceEstimate(s: LeagueState, p: ServicePlayer, year: number): void {
  const policy = policyFor(s);
  if (!policy) return;
  if (!Number.isSafeInteger(year)) throw new Error('Invalid bootstrap service boundary');
  const serviceDays = profileServiceDays(p, policy);
  const ledger = p.service.majorContractService ??= newLedger();
  if (ledger.estimatedBefore) return;
  if (ledger.arbitrationAwards.length || ledger.majorContractSeasons.length || ledger.salaryPayments.some(row => row.basis === 'actual')) throw new Error('Cannot estimate over actual contract history');
  ledger.estimatedBefore = {
    year, serviceDays,
    arbitrationAwards: Math.max(0, Math.min(policy.freeAgencyYears - policy.arbitrationYears, Math.floor(serviceDays / policy.serviceDaysPerYear) - policy.arbitrationYears)),
    basis: 'bootstrap-estimate',
  };
}

/** Actual payment and conservative unknown-period baselines stay distinct and cannot overwrite each other. */
export function recordProfileBasePay(s: LeagueState, p: ServicePlayer, season: number, basePaid: number, basis: 'actual' | 'conservative-bootstrap'): void {
  if (!policyFor(s)) return;
  if (!Number.isSafeInteger(season) || !nonnegative(basePaid)) throw new Error('Invalid base-pay receipt');
  const ledger = p.service.majorContractService ??= newLedger();
  const found = ledger.salaryPayments.find(row => row.season === season);
  if (found) {
    if (found.basePaid !== basePaid || found.basis !== basis) throw new Error('Conflicting base-pay receipt');
    return;
  }
  ledger.salaryPayments.push({ season, basePaid, basis });
}

/** Native-currency renewal, with reserve membership and the payroll calendar supplied explicitly.
 * Existing contractual salary rows survive. No state means no defensible 40-man/minor quote. */
export function profileServiceContractQuote(s: LeagueState | undefined, p: ServicePlayer, year: number, calendar?: ProfileMajorPayCalendar): ServiceContractQuote | undefined {
  const policy = policyFor(s);
  if (!policy) return undefined;
  if (!s) throw new Error('Service-grade salary requires explicit league state');
  if (!Number.isSafeInteger(year)) throw new Error('Invalid contract season');
  const teamId = p.teamId;
  if (teamId && !s.majorRoster?.reserve[teamId]) throw new Error('Service-grade salary requires a canonical reserve list');
  const onReserve = !!teamId && s.majorRoster!.reserve[teamId]!.includes(p.id);
  if (onReserve && p.contract?.major?.kind === 'minor') {
    const effectiveOn = profileTransferPromotionDate(s, p, year);
    if (!effectiveOn) throw new Error('Reserve promotion requires an explicit major contract');
    return createProfileMajorPromotion(s, p, year, effectiveOn).quote;
  }
  const serviceDays = profileServiceDays(p, policy);
  const ledger = p.service.majorContractService;
  const estimate = ledger?.estimatedBefore;
  if (estimate && year < estimate.year) throw new Error('Contract quote precedes its service estimate');
  const recorded = ledger?.arbitrationAwards.filter(row => row.season < year) ?? [];
  const arbitrationAwards = ledger ? (estimate?.arbitrationAwards ?? 0) + recorded.length : undefined;
  const guaranteedSalary = p.contract ? profileContractAnnual(p.contract, year) : undefined;
  let minorAnnualSalary: number | undefined;
  if (!onReserve && guaranteedSalary === undefined) {
    if (!p.profileMinorPayroll) throw new Error('Minor contract requires its payroll level and first-signing date');
    minorAnnualSalary = profileMinorPayProjection(p.profileMinorPayroll, year, calendar, (p.contract as MajorContract | null)?.major?.minorWeekly ?? 0).amount;
  }
  const quote = policy.quote({
    publicGrade: p.scouting.current, age: ageIn(p, year), serviceDays, arbitrationAwards, onReserve,
    subsequentMajorContract: ledger?.majorContractSeasons.some(season => season < year) ?? false,
    previousSalary: salary(p, year - 1), twoYearsAgoSalary: salary(p, year - 2), guaranteedSalary, minorAnnualSalary,
  });
  const previousPaid = ledger?.salaryPayments.find(row => row.season === year - 1)?.basePaid;
  if (quote.minorAnnualMinimum !== null && previousPaid !== undefined) quote.minorAnnualMinimum = Math.max(quote.minorAnnualMinimum, Math.ceil(previousPaid * policy.salaryReduction.minorPreviousPaidMinimumShare * 1_000) / 1_000);
  return quote;
}

/** The expansion and Rule 5 winter transactions reserve an opening place. The incumbent
 * minor agreement remains payable through December before the new major term begins. */
export function profileTransferPromotionDate(s: LeagueState, p: ServicePlayer, year: number): string | undefined {
  const distribution = s.profileDistribution;
  const expanded = distribution?.mlb && distribution.year + 1 === year &&
    distribution.picks.some(pick => pick.id === p.id && pick.to === p.teamId);
  const rule5 = s.profileMlbRule5Holds?.[p.id];
  if (expanded || rule5 && rule5.to === p.teamId && Number(rule5.selectedOn.slice(0, 4)) + 1 === year) {
    return `${year}-01-01`;
  }
  return undefined;
}

/** C1/T1 free-agent offer. It is independent of current ownership and does not manufacture a bonus. */
export function profileServiceMarketOffer(p: Player, year: number) {
  const policy = policyFor();
  if (!policy) return undefined;
  return { years: policy.contractYears(ageIn(p, year)), annual: policy.marketSalary(p.scouting.current), bonus: 0, options: 0 };
}

/** Accepted external major contract terms. Eligibility, cash and reserve admission belong to the caller. */
export function profileMajorSigningQuote(s: LeagueState, p: ServicePlayer, year: number, annual: number, years: number): ServiceContractQuote | undefined {
  const policy = policyFor(s);
  if (!policy) return undefined;
  if (!nonnegative(annual) || annual < policy.majorMinimum || !Number.isSafeInteger(years) || years < 1) throw new Error('Invalid major signing offer');
  const service = profileServiceDays(p, policy), ledger = p.service.majorContractService;
  const subsequent = ledger?.majorContractSeasons.some(season => season < year) ?? false;
  const previousPaid = ledger?.salaryPayments.find(row => row.season === year - 1)?.basePaid ?? 0;
  const minimum = service > 0 || subsequent ? policy.fortyManMinor.subsequentOrService : policy.fortyManMinor.first;
  return { kind: 'freeAgent', annual, years, minorAnnualMinimum: Math.max(minimum, Math.ceil(previousPaid * policy.salaryReduction.minorPreviousPaidMinimumShare * 1_000) / 1_000) };
}

/** An unsigned plan for the real signing date. The returned salary line is a T0 budget projection,
 * not an annual guarantee or a receipt. The caller applies both fields only after admission checks. */
export function createProfileMinorSigning(s: LeagueState, p: ServicePlayer, teamId: TeamId, date: string, bonus: number, level: ProfileMinorLevel = 'Rookie') {
  if (!policyFor(s)) throw new Error('Minor-calendar signing requires a service-grade profile');
  if (!validDate(date) || !nonnegative(bonus) || !s.teams.some(team => team.id === teamId)) throw new Error('Invalid minor contract signing');
  const year = Number(date.slice(0, 4));
  const minorPayroll: ProfileMinorPayroll = p.profileMinorPayroll ? { ...p.profileMinorPayroll, level } : { level, firstSignedOn: date, firstSignedBasis: 'recorded' };
  const amount = profileMinorPayProjection({ ...minorPayroll, firstSignedOn: date }, year).amount;
  const contract: MajorContract = {
    teamId, kind: 'rookie', signedIn: year, signingBonus: bonus, salaries: [{ season: year, amount }],
    major: { kind: 'minor', signedOn: date, majorSalaryGuaranteed: false, minorAnnualMinimum: 0, minorWeekly: 0, basis: 'negotiated',
      term: createProfileContractTerm({ signedOn: date, salaries: [{ season: year, amount }], signingBonus: bonus }) },
  };
  return { contract, minorPayroll };
}

/** Contract conversion plan only. A minor salary projection is not an existing major guarantee.
 * Reserve admission and the budget are checked before the caller accepts this plan. */
export function createProfileMajorPromotion(s: LeagueState, p: ServicePlayer, year: number, date: string) {
  const policy = policyFor(s);
  if (!policy || !p.teamId || !validDate(date) || !p.profileMinorPayroll) throw new Error('Incomplete major promotion context');
  if (date < p.profileMinorPayroll.firstSignedOn) throw new Error('Major promotion cannot precede the first professional signing');
  const ledger = p.service.majorContractService, serviceDays = profileServiceDays(p, policy);
  const previousMajor = p.contract?.major?.kind === 'major';
  const existingAnnual = previousMajor ? profileContractAnnual(p.contract, year) : undefined;
  const quote = policy.quote({ publicGrade: p.scouting.current, age: ageIn(p, year), serviceDays, onReserve: true,
    arbitrationAwards: ledger ? (ledger.estimatedBefore?.arbitrationAwards ?? 0) + ledger.arbitrationAwards.filter(row => row.season < year).length : undefined,
    subsequentMajorContract: ledger?.majorContractSeasons.some(season => season < year) ?? false,
    previousSalary: previousMajor ? salary(p, year - 1) : undefined,
    twoYearsAgoSalary: previousMajor ? salary(p, year - 2) : undefined,
    guaranteedSalary: existingAnnual });
  const previousPaid = ledger?.salaryPayments.find(row => row.season === year - 1)?.basePaid ?? 0;
  quote.minorAnnualMinimum = Math.max(quote.minorAnnualMinimum!, Math.ceil(previousPaid * policy.salaryReduction.minorPreviousPaidMinimumShare * 1_000) / 1_000);
  // An existing accepted term is not a new one-year deal merely because this season is queried.
  if (existingAnnual !== undefined) return { contract: structuredClone(p.contract!), quote };
  const term = createProfileContractTerm({ signedOn: date,
    salaries: Array.from({ length: quote.years }, (_, index) => ({ season: year + index, amount: quote.annual })), signingBonus: 0 });
  const contract: MajorContract = {
    teamId: p.teamId, kind: quote.years > 1 ? 'multiYear' : 'standard', signedIn: year - 1,
    signingBonus: p.contract?.signingBonus ?? 0,
    salaries: [...(p.contract?.salaries.filter(row => row.season < year).slice(-3) ?? []), ...term.salaries.map(row => ({ ...row }))],
    major: { kind: 'major', signedOn: date, majorSalaryGuaranteed: quote.kind === 'freeAgent' || p.contract?.major?.majorSalaryGuaranteed === true, minorAnnualMinimum: quote.minorAnnualMinimum!, minorWeekly: p.contract?.major?.minorWeekly ?? 0, basis: 'C1-T1-C2', term },
  };
  return { contract, quote };
}

/** Called after an actual contract is accepted, not while comparing bids. Metadata can survive shared
 * contract replacement without treating the inherited Contract.kind as 40-man registration. */
export function recordProfileContract(s: LeagueState, p: ServicePlayer, contract: MajorContract, year: number, date: string, quote: ServiceContractQuote, options: { guarantee: boolean; basis: ProfileMajorContractTerms['basis']; term: ProfileContractTerm }): void {
  const policy = policyFor(s);
  if (!policy) return;
  invalidateMajorOwnership(s);
  const isMajor = quote.minorAnnualMinimum !== null;
  const terms: ProfileMajorContractTerms = { kind: isMajor ? 'major' : 'minor', signedOn: options.term?.signedOn,
    majorSalaryGuaranteed: isMajor && options.guarantee, minorAnnualMinimum: quote.minorAnnualMinimum ?? 0,
    minorWeekly: (p.contract as MajorContract | null)?.major?.minorWeekly ?? 0, basis: options.basis, term: options.term };
  const accepted = { ...contract, major: terms };
  const problem = profileContractTermProblem(accepted);
  if (problem) throw new Error(problem);
  const amount = profileContractAnnual(accepted, year);
  if (!validDate(date) || date < options.term.signedOn || amount === undefined || !nonnegative(amount) || !nonnegative(quote.annual)) throw new Error('Invalid accepted profile contract');
  const previous = p.contract?.major;
  if (previous?.majorSalaryGuaranteed && profileContractAnnual(p.contract, year) !== undefined) {
    const existing = requireProfileContractTerm(p.contract);
    const sameTerm = options.term.signedOn === existing.signedOn && options.term.firstSeason === existing.firstSeason && options.term.lastSeason === existing.lastSeason
      && options.term.signingBonus === existing.signingBonus && options.term.salaries.length === existing.salaries.length
      && options.term.salaries.every((row, index) => row.season === existing.salaries[index]!.season && row.amount === existing.salaries[index]!.amount);
    if (!options.guarantee || !sameTerm) throw new Error('Cannot replace an existing guaranteed contract term');
  }
  const award = p.service.majorContractService?.arbitrationAwards.find(row => row.season === year);
  if (quote.kind === 'arbitration' && award && award.annual !== amount) throw new Error('Conflicting arbitration contract');
  const ledger = p.service.majorContractService ??= newLedger();
  if (isMajor && !ledger.majorContractSeasons.includes(year)) ledger.majorContractSeasons.push(year);
  if (quote.kind === 'arbitration' && !award) {
    const estimated = s.profileHistory?.kind === 'fast' && (!s.profileCash || date < s.profileCash.openedOn);
    ledger.arbitrationAwards.push({ season: year, annual: amount, basis: estimated ? 'bootstrap-estimate' : 'actual' });
  }
  contract.major = { ...terms, term: structuredClone(options.term) };
}
