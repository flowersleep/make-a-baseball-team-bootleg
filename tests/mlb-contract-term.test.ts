import { afterEach, beforeEach, expect, it } from 'vitest';
import { createProfileContractTerm, profileContractAnnual, profileContractTermProblem, profileGuaranteedContractAav } from '../src/league/profile-contract-term';
import { createProfileMajorPromotion, createProfileMinorSigning, initializeProfileServiceEstimate, recordProfileContract } from '../src/league/profile-service-contracts';
import { projectProfileMajorPayroll } from '../src/league/profile-major-payroll';
import { initializeProfileHistoryFinanceEstimate, recordProfileHistoryFinanceEstimate } from '../src/league/profile-finance-estimates';
import { createHistoryState } from '../src/league/history';
import { fillProfileHistoryVacancies } from '../src/league/profile-major-history';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { setSalary } from '../src/league/offseason';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { Contract, Player } from '../src/model/types';
import type { LeagueState } from '../src/league/state';

let restore: () => void;
beforeEach(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' }); });
afterEach(() => { setEra(null); restore(); });

function guaranteed(): Contract {
  const salaries = [2027, 2028, 2029, 2030].map(season => ({ season, amount: 15_000 }));
  return { teamId: 'club', kind: 'multiYear', signedIn: 2026, signingBonus: 900,
    salaries: [{ season: 2024, amount: 20 }, { season: 2025, amount: 30 }, { season: 2026, amount: 40 }, ...salaries],
    major: { kind: 'major', signedOn: '2026-11-18', majorSalaryGuaranteed: true, minorAnnualMinimum: 127.1, minorWeekly: 0, basis: 'negotiated',
      term: createProfileContractTerm({ signedOn: '2026-11-18', salaries, signingBonus: 400 }) } };
}

function fixture() {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.league = 'mlb'; s.year = 2026;
  const p = Object.values(s.players)[0]! as Player;
  p.birthday = '1998-01-01'; p.scouting.current = 60; p.service.creditedSeasons = 6; p.service.carriedDays = 0;
  s.players = { [p.id]: p }; s.majorRoster = { reserve: { [p.teamId!]: [p.id] } };
  s.rosters[p.teamId!] = { active: [p.id], futures: [], third: [] };
  const plan = createProfileMinorSigning(s, p, p.teamId!, '2026-07-15', 500, 'AAA');
  p.contract = plan.contract; p.profileMinorPayroll = plan.minorPayroll;
  initializeProfileServiceEstimate(s, p, 2026);
  return { s, p };
}

it('assesses only the explicit current agreement, including its own bonus once', () => {
  const c = guaranteed();
  expect(profileContractTermProblem(c)).toBeNull();
  for (const year of [2027, 2028, 2029, 2030]) expect(profileGuaranteedContractAav(c, year)).toBe(15_100);
  expect(profileGuaranteedContractAav(c, 2026)).toBe(0);
  expect(profileGuaranteedContractAav(c, 2031)).toBe(0);
  expect(profileContractAnnual(c, 2026)).toBeUndefined();
  expect(profileContractAnnual(c, 2027)).toBe(15_000);
  c.salaries.unshift({ season: 2024, amount: 999_999 });
  expect(profileGuaranteedContractAav(c, 2027)).toBe(15_100);
});

it('distinguishes known out-of-term zero from missing evidence and conflicting current salary rows', () => {
  const c = guaranteed();
  delete c.major!.term;
  expect(() => profileGuaranteedContractAav(c, 2031)).toThrow('Missing explicit');
  const mismatch = guaranteed();
  mismatch.salaries.unshift({ season: 2027, amount: 20 });
  expect(profileContractTermProblem(mismatch)).toMatch(/contradicts/);
  expect(() => profileGuaranteedContractAav(mismatch, 2027)).toThrow('contradicts');
  const missing = guaranteed(); missing.salaries = missing.salaries.filter(row => row.season !== 2028);
  expect(profileContractTermProblem(missing)).toMatch(/contradicts/);
  expect(profileContractTermProblem(null)).toBeNull();
  expect(profileContractTermProblem({})).toMatch(/metadata/);
});

it('rechecks every mutable contract fact after a successful runtime validation', () => {
  const edits: ((c: Contract) => void)[] = [
    c => { c.major!.minorAnnualMinimum = -1; },
    c => { c.major!.minorWeekly = NaN; },
    c => { c.major!.kind = 'minor'; },
    c => { c.major!.signedOn = '2026-11-19'; },
    c => { c.major!.term!.lastSeason++; },
    c => { c.major!.term!.salaries[0]!.amount++; },
    c => { c.major!.term!.signingBonus = Infinity; },
    c => { c.salaries[3]!.amount++; },
    c => { c.salaries[0] = { season: 2027, amount: 1 }; },
    c => { c.salaries.splice(3, 1); },
    c => { delete c.major!.term; },
  ];
  for (const edit of edits) {
    const c = guaranteed();
    expect(profileContractAnnual(c, 2027)).toBe(15_000);
    expect(profileContractAnnual(c, 2027)).toBe(15_000);
    edit(c);
    expect(profileContractTermProblem(c)).not.toBeNull();
    expect(() => profileContractAnnual(c, 2027)).toThrow();
  }
  const c = guaranteed();
  expect(profileContractAnnual(c, 2027)).toBe(15_000);
  c.salaries[3]!.amount = c.major!.term!.salaries[0]!.amount = 16_000;
  expect(profileContractAnnual(c, 2027)).toBe(16_000);
  expect(profileContractAnnual(structuredClone(c), 2027)).toBe(16_000);
});

it('rejects incomplete, duplicate, reversed and non-finite agreement evidence without inferring years', () => {
  const input = { signedOn: '2026-11-18', salaries: [{ season: 2027, amount: 780 }], signingBonus: 0 };
  const invalid = [
    { ...input, salaries: [] }, { ...input, signedOn: '2026-02-30' }, { ...input, signingBonus: -1 },
    { ...input, salaries: [{ season: 2027, amount: NaN }] },
    { ...input, salaries: [{ season: 2027, amount: 780 }, { season: 2027, amount: 780 }] },
    { ...input, salaries: [{ season: 2027, amount: 780 }, { season: 2029, amount: 780 }] },
    { ...input, salaries: [{ season: 2028, amount: 780 }, { season: 2027, amount: 780 }] },
  ];
  for (const row of invalid) expect(() => createProfileContractTerm(row)).toThrow();
  const term = createProfileContractTerm(input); input.salaries[0]!.amount = 900;
  expect(term.salaries[0]!.amount).toBe(780);
});

it('promotes an actual minor signing without recycling its paid bonus into the major AAV', () => {
  const { s, p } = fixture();
  p.contract!.salaries.unshift({ season: 2024, amount: 20 }, { season: 2025, amount: 30 });
  const plan = createProfileMajorPromotion(s, p, 2027, '2026-11-18');
  expect(plan.contract.signingBonus).toBe(500); // Legacy history is retained, not charged again.
  expect(plan.contract.major!.term).toMatchObject({ firstSeason: 2027, lastSeason: 2030, signingBonus: 0 });
  recordProfileContract(s, p, plan.contract, 2027, '2026-11-18', plan.quote,
    { guarantee: true, basis: 'C1-T1-C2', term: plan.contract.major!.term! });
  p.contract = plan.contract;
  expect(profileGuaranteedContractAav(p.contract, 2027)).toBe(15_000);
  expect(projectProfileMajorPayroll(s, p.teamId!, 2027)).toMatchObject({ major: 15_000, minor: 0 });
  const before = structuredClone(p.contract);
  const continuing = createProfileMajorPromotion(s, p, 2028, '2027-11-18');
  expect(continuing.contract).toEqual(before);
  recordProfileContract(s, p, continuing.contract, 2028, '2027-11-18', continuing.quote,
    { guarantee: true, basis: 'C1-T1-C2', term: continuing.contract.major!.term! });
  expect(continuing.contract).toEqual(before);
  expect(profileGuaranteedContractAav(continuing.contract, 2028)).toBe(15_000);
});

it('rejects shrinking an in-progress guarantee before changing contract or service evidence', () => {
  const { s, p } = fixture(); p.contract = { ...guaranteed(), teamId: p.teamId! };
  const shortened = createProfileContractTerm({ signedOn: '2027-11-18', salaries: [{ season: 2028, amount: 15_000 }], signingBonus: 0 });
  const accepted = structuredClone(p.contract), before = structuredClone({ p, accepted });
  expect(() => recordProfileContract(s, p, accepted, 2028, '2027-11-18',
    { kind: 'guaranteed', annual: 15_000, years: 1, minorAnnualMinimum: 127.1 },
    { guarantee: true, basis: 'C1-T1-C2', term: shortened })).toThrow('existing guaranteed');
  expect({ p, accepted }).toEqual(before);
});

it('starts a distinct renewal term after expiration and preserves the preceding records', () => {
  const { s, p } = fixture(); p.contract = { ...guaranteed(), teamId: p.teamId! };
  const plan = createProfileMajorPromotion(s, p, 2031, '2030-11-18');
  expect(plan.contract.major!.term).toMatchObject({ signedOn: '2030-11-18', firstSeason: 2031, lastSeason: 2033, signingBonus: 0 });
  expect(plan.contract.salaries.slice(0, 3).map(row => row.season)).toEqual([2028, 2029, 2030]);
  expect(profileGuaranteedContractAav(plan.contract, 2030)).toBe(0);
  expect(profileGuaranteedContractAav(plan.contract, 2031)).toBe(15_000);
});

it('uses explicit agreement AAV in a complete F-est year without turning it into a pay receipt', () => {
  const s = createHistoryState('contract-aav-origin'); s.profileHistory = { kind: 'fast', throughYear: 2014 };
  initializeProfileHistoryFinanceEstimate(s, 1995);
  const opening = structuredClone(s.profileFinanceEstimates!);
  fillProfileHistoryVacancies(s, 1995);
  const team = s.teams[0]!, p = Object.values(s.players).find(p => p.teamId === team.id)!;
  s.majorRoster = { reserve: { [team.id]: [p.id] } };
  const c = guaranteed(), salaries = [1995, 1996, 1997, 1998].map(season => ({ season, amount: 300_000 }));
  c.teamId = team.id; c.major!.signedOn = '1995-01-15';
  c.major!.term = createProfileContractTerm({ signedOn: '1995-01-15', salaries, signingBonus: 4_000 });
  c.salaries = [{ season: 1992, amount: 20 }, { season: 1993, amount: 30 }, { season: 1994, amount: 40 }, ...salaries];
  p.contract = c;
  const paymentEvidence = structuredClone(p.service.majorContractService?.salaryPayments);
  recordProfileHistoryFinanceEstimate(s, 1995);
  const first = s.profileFinanceEstimates!.seasons.find(row => row.clubId === team.id)!;
  expect(first.expenses.tax).toBeGreaterThan(0);
  const book = structuredClone(s.profileFinanceEstimates);
  s.profileFinanceEstimates = opening;
  c.salaries[0]!.amount = 1_000_000; c.signingBonus = 900_000;
  recordProfileHistoryFinanceEstimate(s, 1995);
  expect(s.profileFinanceEstimates).toEqual(book);
  expect(p.service.majorContractService?.salaryPayments).toEqual(paymentEvidence);
});

it('keeps same-season minor projections out of a newly accepted major term', () => {
  const { s, p } = fixture();
  const oldMinorAmount = p.contract!.salaries[0]!.amount;
  const plan = createProfileMajorPromotion(s, p, 2026, '2026-08-01');
  expect(plan.contract.salaries.filter(row => row.season === 2026)).toEqual([{ season: 2026, amount: 15_000 }]);
  expect(plan.contract.major!.term!.salaries.some(row => row.amount === oldMinorAmount)).toBe(false);
  expect(profileGuaranteedContractAav(plan.contract, 2026)).toBe(15_000);
});

it('records an explicit annual renewal while leaving an ongoing guaranteed contract unchanged', () => {
  const { s, p } = fixture();
  p.service.creditedSeasons = 1;
  p.contract = createProfileMajorPromotion(s, p, 2027, '2026-11-18').contract;
  s.profileCalendar = { year: 2027, date: '2027-11-18', completed: [] };
  setSalary(p, 2028, 880, s);
  expect(p.contract!.major!.term).toMatchObject({ firstSeason: 2028, lastSeason: 2028, signingBonus: 0, salaries: [{ season: 2028, amount: 880 }] });
  setSalary(p, 2028, 990, s);
  expect(p.contract!.salaries.filter(row => row.season === 2028)).toEqual([{ season: 2028, amount: 990 }]);
  expect(p.contract!.major!.term!.salaries).toEqual([{ season: 2028, amount: 990 }]);
  p.contract = { ...guaranteed(), teamId: p.teamId! };
  const before = structuredClone(p);
  setSalary(p, 2028, 15_000, s);
  expect(p).toEqual(before);
  expect(() => setSalary(p, 2028, 16_000, s)).toThrow('guaranteed salary');
  expect(p).toEqual(before);
});
