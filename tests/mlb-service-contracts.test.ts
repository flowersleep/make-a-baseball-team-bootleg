import { afterEach, beforeEach, expect, it } from 'vitest';
import { setEra } from '../src/league/era';
import { registerProfileForTest } from '../src/rules/profile';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { MLB_CONTRACTS, MLB_SERVICE_ARBITRATION } from '../src/rules/profiles/mlb-contracts';
import { MLB_CURRENCY } from '../src/rules/profiles/mlb-currency';
import { MLB_MAJOR_ROSTER, MLB_RULES, mlbRulesOfYear } from '../src/rules/profiles/mlb-rules';
import { createProfileMinorSigning, initializeProfileServiceEstimate, profileServiceContractQuote, profileServiceMarketOffer, recordProfileBasePay, recordProfileContract, type ProfileMajorService } from '../src/league/profile-service-contracts';
import { profileMinorPayProjection, projectProfileMajorPayroll, type ProfileMinorPayroll } from '../src/league/profile-major-payroll';
import { estimatedSalary, freeAgentContract, renewSalary } from '../src/league/contracts';
import { faPrice, profileFaSigningProblem, signTalk, type FaMarket, type FaTalk } from '../src/league/fa';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';
import type { Contract, Player } from '../src/model/types';
import { createProfileContractTerm } from '../src/league/profile-contract-term';

let restore: () => void;
beforeEach(() => {
  restore = registerProfileForTest({ ...NPB_PROFILE, id: 'mlb', rules: MLB_RULES, rulesOfYear: mlbRulesOfYear, contracts: MLB_CONTRACTS, serviceArbitration: MLB_SERVICE_ARBITRATION, majorRoster: MLB_MAJOR_ROSTER, currency: MLB_CURRENCY });
  setEra({ league: 'mlb' });
});
afterEach(() => { setEra(null); restore(); });

function fixture() {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.league = 'mlb'; s.year = 2026;
  const p = Object.values(s.players)[0]! as Player & { profileMinorPayroll?: ProfileMinorPayroll; service: Player['service'] & { majorContractService?: ProfileMajorService } };
  p.birthday = '1998-01-01'; p.scouting.current = 60;
  p.service.creditedSeasons = 3; p.service.carriedDays = 0;
  p.contract = { teamId: p.teamId!, kind: 'standard', signedIn: 2025, signingBonus: 0, salaries: [{ season: 2026, amount: 780 }],
    major: { kind: 'major', signedOn: '2025-11-18', majorSalaryGuaranteed: false, minorAnnualMinimum: 127.1, minorWeekly: 0, basis: 'C1-T1-C2',
      term: createProfileContractTerm({ signedOn: '2025-11-18', salaries: [{ season: 2026, amount: 780 }], signingBonus: 0 }) } };
  p.profileMinorPayroll = { level: 'AAA', firstSignedOn: '2018-07-15', firstSignedBasis: 'historical-S15' };
  s.majorRoster = { reserve: { [p.teamId!]: [p.id] } };
  return { s, p };
}

it('requires state and explicit arbitration history, then leaves repeated C1 quotes read-only', () => {
  const { s, p } = fixture();
  expect(() => profileServiceContractQuote(undefined, p, 2027)).toThrow('explicit league state');
  expect(() => profileServiceContractQuote(s, p, 2027)).toThrow('recorded award participation');
  initializeProfileServiceEstimate(s, p, 2027);
  expect(p.service.majorContractService!.estimatedBefore).toEqual({ year: 2027, serviceDays: 516, arbitrationAwards: 0, basis: 'bootstrap-estimate' });
  const before = structuredClone(p);
  expect(profileServiceContractQuote(s, p, 2027)).toMatchObject({ kind: 'arbitration', annual: 4_500, years: 1 });
  expect(profileServiceContractQuote(s, p, 2027)).toMatchObject({ annual: 4_500 });
  expect(p).toEqual(before);
});

it('records accepted arbitration once and advances the next award only after that season', () => {
  const { s, p } = fixture();
  initializeProfileServiceEstimate(s, p, 2027);
  const quote = profileServiceContractQuote(s, p, 2027)!;
  const contract: Contract = { teamId: p.teamId!, kind: 'standard', signedIn: 2026, signingBonus: 0, salaries: [{ season: 2027, amount: quote.annual }] };
  recordProfileContract(s, p, contract, 2027, '2026-11-18', quote, { guarantee: false, basis: 'C1-T1-C2', term: createProfileContractTerm({ signedOn: '2026-11-18', salaries: contract.salaries, signingBonus: 0 }) });
  recordProfileContract(s, p, contract, 2027, '2026-11-18', quote, { guarantee: false, basis: 'C1-T1-C2', term: createProfileContractTerm({ signedOn: '2026-11-18', salaries: contract.salaries, signingBonus: 0 }) });
  p.contract = contract;
  expect(p.service.majorContractService!.arbitrationAwards).toEqual([{ season: 2027, annual: 4_500, basis: 'actual' }]);
  expect(profileServiceContractQuote(s, p, 2027)).toMatchObject({ kind: 'guaranteed', annual: 4_500 });
  expect(profileServiceContractQuote(s, p, 2028)).toMatchObject({ kind: 'arbitration', annual: 7_500 });
  expect(() => initializeProfileServiceEstimate(s, p, 2028)).not.toThrow(); // Existing boundary is never replaced.
  expect(p.service.majorContractService!.estimatedBefore!.year).toBe(2027);
});

it('keeps ownership/minor salary distinct from reserve salary and preserves known future guarantees', () => {
  const { s, p } = fixture();
  s.majorRoster!.reserve[p.teamId!] = [];
  const expected = profileMinorPayProjection(p.profileMinorPayroll!, 2027).amount;
  expect(profileServiceContractQuote(s, p, 2027)).toMatchObject({ kind: 'minor', annual: expected, minorAnnualMinimum: null });
  const metadata = p.profileMinorPayroll;
  delete p.profileMinorPayroll;
  expect(() => profileServiceContractQuote(s, p, 2027)).toThrow('payroll level');
  p.contract!.salaries.push({ season: 2027, amount: 900 });
  p.contract!.major!.majorSalaryGuaranteed = true;
  p.contract!.major!.term = createProfileContractTerm({ signedOn: '2025-11-18', salaries: p.contract!.salaries, signingBonus: 0 });
  expect(profileServiceContractQuote(s, p, 2027)).toMatchObject({ kind: 'guaranteed', annual: 900 });
  p.profileMinorPayroll = metadata;
});

it('uses separately recorded pay for the minor reduction floor and C1/T1 for market value', () => {
  const { s, p } = fixture();
  initializeProfileServiceEstimate(s, p, 2027);
  recordProfileBasePay(s, p, 2026, 1_000, 'actual');
  expect(profileServiceContractQuote(s, p, 2027)).toMatchObject({ minorAnnualMinimum: 500 });
  expect(() => recordProfileBasePay(s, p, 2026, 1_000, 'conservative-bootstrap')).toThrow('Conflicting');
  p.career = []; // Market price is the accepted public-grade model, not the zero-WAR compatibility table.
  expect(profileServiceMarketOffer(p, 2027)).toEqual({ years: 4, annual: 15_000, bonus: 0, options: 0 });
  expect(faPrice(p, 2027)).toEqual({ years: 4, annual: 15_000, bonus: 0, options: 0 });
  expect(freeAgentContract(p, p.teamId!, 2027).salaries).toEqual([2027, 2028, 2029, 2030].map(season => ({ season, amount: 15_000 })));
  expect(renewSalary(p, 2027, s)).toBe(4_500);
  expect(estimatedSalary(p, 2027, s)).toBe(4_500);
  expect(() => renewSalary(p, 2027)).toThrow('explicit league state');
});

it('plans a July minor signing without adding a 40-man place or paying before the actual signature', () => {
  const { s, p } = fixture();
  delete p.profileMinorPayroll;
  const before = structuredClone(p), reserve = structuredClone(s.majorRoster);
  const plan = createProfileMinorSigning(s, p, p.teamId!, '2026-07-15', 150);
  expect(plan.contract).toMatchObject({ signedIn: 2026, signingBonus: 150, major: { kind: 'minor', signedOn: '2026-07-15', majorSalaryGuaranteed: false } });
  expect(plan.minorPayroll).toEqual({ level: 'Rookie', firstSignedOn: '2026-07-15', firstSignedBasis: 'recorded' });
  expect(plan.contract.salaries).toEqual([{ season: 2026, amount: profileMinorPayProjection(plan.minorPayroll, 2026).amount }]);
  expect(plan.contract.salaries[0]!.amount).toBeLessThan(profileMinorPayProjection({ ...plan.minorPayroll, firstSignedOn: '2026-01-01' }, 2026).amount);
  expect(s.majorRoster).toEqual(reserve); expect(p).toEqual(before);
});

it('rechecks 40-man room at actual FA acceptance and records a major guarantee on its real date', () => {
  const { s, p } = fixture();
  const from = p.teamId!, to = s.teams.find(team => team.id !== from)!.id;
  s.user = null; s.players = { [p.id]: p }; s.rosters = { [from]: { active: [p.id], futures: [], third: [] }, [to]: { active: [], futures: [], third: [] } };
  s.majorRoster = { reserve: { [from]: [p.id], [to]: [] } };
  p.service.creditedSeasons = 6;
  const offer = faPrice(p, 2027);
  const talk: FaTalk = { id: p.id, from, grade: 'C', price: offer, ask: offer.annual * offer.years, floor: 1, demands: [], loyalty: 0, patience: 0, offers: {}, interest: {}, notes: [] };
  const market: FaMarket = { year: 2026, round: 0, limit: Infinity, userLimit: Infinity, userFree: false, talks: { [p.id]: talk }, order: [p.id], signedOut: {}, news: [], openedOn: '2026-11-05' };
  s.majorRoster.reserve[to] = Array.from({ length: 40 }, (_, i) => `held-${i}`);
  const before = structuredClone(p);
  expect(profileFaSigningProblem(s, market, talk, to, offer, 2027)).not.toBeNull();
  expect(() => signTalk(s, market, talk, to, offer, 0, 2027)).toThrow();
  expect(p).toEqual(before);
  s.majorRoster.reserve[to] = [];
  expect(profileFaSigningProblem(s, market, talk, to, offer, 2027)).toBeNull();
  signTalk(s, market, talk, to, offer, 0, 2027);
  expect(p.teamId).toBe(to);
  expect(s.majorRoster.reserve[from]).toEqual([]);
  expect(s.majorRoster.reserve[to]).toEqual([p.id]);
  expect(p.contract!.major).toMatchObject({ kind: 'major', signedOn: '2026-11-05', majorSalaryGuaranteed: true, minorAnnualMinimum: 127.1 });
  expect(p.service.majorContractService!.majorContractSeasons).toEqual([2027]);
  const acceptedState = structuredClone({ s, market });
  expect(() => signTalk(s, market, talk, from, { ...offer, annual: offer.annual + 1 }, 1, 2027)).toThrow('existing guaranteed');
  expect({ s, market }).toEqual(acceptedState);
});

it('separates minor budget forecasts from major commitments without double-counting guarantees', () => {
  const { s, p } = fixture(), team = p.teamId!;
  s.players = { [p.id]: p }; s.rosters[team] = { active: [], futures: [p.id], third: [] };
  const signing = createProfileMinorSigning(s, p, team, '2026-07-15', 0, 'AAA');
  p.contract = signing.contract; p.profileMinorPayroll = signing.minorPayroll;
  expect(projectProfileMajorPayroll(s, team, 2026)).toMatchObject({ major: 0, minor: signing.contract.salaries[0]!.amount, basis: 'contract-budget-projection' });
  p.contract = { ...p.contract, salaries: [{ season: 2026, amount: 1_500 }], major: { kind: 'major', signedOn: '2025-11-18', majorSalaryGuaranteed: true, minorAnnualMinimum: 127.1, minorWeekly: 0, basis: 'negotiated',
    term: createProfileContractTerm({ signedOn: '2025-11-18', salaries: [{ season: 2026, amount: 1_500 }], signingBonus: 0 }) } };
  expect(projectProfileMajorPayroll(s, team, 2026)).toMatchObject({ major: 1_500, minor: 0 });
  p.contract.major!.majorSalaryGuaranteed = false;
  expect(projectProfileMajorPayroll(s, team, 2026)).toMatchObject({ major: 1_500, minor: 127.1 });
  s.rosters[team]!.active = [p.id]; s.rosters[team]!.futures = [];
  expect(projectProfileMajorPayroll(s, team, 2026)).toMatchObject({ major: 1_500, minor: 0 });
  expect(projectProfileMajorPayroll(s, team, 2026, { without: [p.id] })).toMatchObject({ major: 0, minor: 0 });
});

it('leaves KBO service and contract records untouched', () => {
  const { s, p } = fixture(); s.league = 'kbo'; setEra(null);
  const before = structuredClone(p);
  expect(profileServiceContractQuote(s, p, 2027)).toBeUndefined();
  expect(profileServiceMarketOffer(p, 2027)).toBeUndefined();
  initializeProfileServiceEstimate(s, p, 2027);
  recordProfileBasePay(s, p, 2026, 500, 'actual');
  expect(p).toEqual(before);
});
