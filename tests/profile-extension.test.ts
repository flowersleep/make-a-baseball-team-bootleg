import { afterEach, beforeEach, expect, it } from 'vitest';
import { setEra } from '../src/league/era';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { registerProfileForTest } from '../src/rules/profile';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';
import { createProfileContractTerm, profileContractAnnual, profileContractTermProblem } from '../src/league/profile-contract-term';
import { recordProfileExtension } from '../src/league/profile-extension';
import { projectProfileMajorPayroll } from '../src/league/profile-major-payroll';
import type { Contract } from '../src/model/types';
let restore: () => void;
beforeEach(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' }); });
afterEach(() => { setEra(null); restore(); });
function fixture() {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.league = 'mlb'; s.year = 2026; s.phase = 'regular';
  const p = Object.values(s.players)[0]!;
  s.players = { [p.id]: p };
  s.rosters = { [p.teamId!]: { active: [p.id], futures: [], third: [] } };
  s.majorRoster = { reserve: { [p.teamId!]: [p.id] } };
  p.contract = { teamId: p.teamId!, kind: 'standard', signedIn: 2025, signingBonus: 0,
    salaries: [{ season: 2026, amount: 1_500 }], major: { kind: 'major', signedOn: '2026-01-01',
      majorSalaryGuaranteed: false, minorAnnualMinimum: 127.1, minorWeekly: 0, basis: 'C1-T1-C2',
      term: createProfileContractTerm({ signedOn: '2026-01-01', salaries: [{ season: 2026, amount: 1_500 }], signingBonus: 0 }) } };
  p.profileMinorPayroll = { level: 'AAA', firstSignedOn: '2018-07-15', firstSignedBasis: 'historical-S15' };
  p.service.majorContractService = { arbitrationAwards: [], majorContractSeasons: [2026], salaryPayments: [{ season: 2025, basePaid: 1_000, basis: 'actual' }] };
  return { s, p };
}

it('keeps current pay and paid receipts while attaching a guaranteed future extension', () => {
  const { s, p } = fixture(), history = structuredClone(p.service.majorContractService);
  const next: Contract = { teamId: p.teamId!, kind: 'multiYear', signedIn: 2026, signingBonus: 0,
    salaries: [{ season: 2027, amount: 2_000 }, { season: 2028, amount: 2_000 }] };
  const before = projectProfileMajorPayroll(s, p.teamId!, 2026)!.major;
  recordProfileExtension(s, p, next, 2027); p.contract = next;
  expect(profileContractTermProblem(next)).toBeNull();
  expect(next.major).toMatchObject({ kind: 'major', majorSalaryGuaranteed: true, signedOn: '2026-10-01' });
  expect(profileContractAnnual(next, 2026)).toBe(1_500);
  expect(profileContractAnnual(next, 2027)).toBe(2_000);
  expect(projectProfileMajorPayroll(s, p.teamId!, 2026)!.major).toBe(before);
  expect(p.service.majorContractService!.salaryPayments).toEqual(history!.salaryPayments);
  expect(p.service.majorContractService!.arbitrationAwards).toEqual(history!.arbitrationAwards);
});

it('leaves KBO contract objects byte-identical and rejects overwriting an existing future guarantee', () => {
  const { s, p } = fixture();
  const contract: Contract = { teamId: p.teamId!, kind: 'multiYear', signedIn: 2026, signingBonus: 0,
    salaries: [{ season: 2027, amount: 2_000 }, { season: 2028, amount: 2_000 }] };
  delete s.league; const before = JSON.stringify(contract);
  recordProfileExtension(s, p, contract, 2027);
  expect(JSON.stringify(contract)).toBe(before);
  s.league = 'mlb'; recordProfileExtension(s, p, contract, 2027); p.contract = contract;
  const replacement = structuredClone(contract); replacement.salaries.find(row => row.season === 2027)!.amount++;
  expect(() => recordProfileExtension(s, p, replacement, 2027)).toThrow('Cannot replace an existing guaranteed');
});
