import { afterAll, beforeAll, expect, it } from 'vitest';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { createHistoryState } from '../src/league/history';
import { developmentClass } from '../src/leagues/us/player-supply';
import { createProfileContractTerm } from '../src/league/profile-contract-term';
import { createProfileMinorSigning } from '../src/league/profile-service-contracts';
import { createProfileCashRuntime, runtimeAcquisitionCash } from '../src/league/profile-cash-runtime';
import { finishProfileCashDay } from '../src/league/profile-cash-state';
import { addCalendarDays } from '../src/league/profile-calendar';
import { profileFixedMajorPayCalendar } from '../src/league/profile-major-payroll';
import { profileAnnualCbtRows, profileAnnualCbtProblem, settleProfileAnnualCbt } from '../src/league/profile-annual-cbt';
import { profileCashRuntimeProblem } from '../src/league/profile-cash-runtime-validation';

let restore: () => void;
beforeAll(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' }); });
afterAll(() => { setEra(null); restore(); });
function fixture(annual = 500_000, signedOn = '2026-01-15', years = 2) {
  const s = createHistoryState('annual-cbt'); s.year = 2026; s.phase = 'regular';
  const calendar = profileFixedMajorPayCalendar(2026), home = s.teams[0]!.id, other = s.teams[1]!.id;
  const openedOn = signedOn > calendar.majorOpening ? signedOn : calendar.majorOpening;
  s.profileCash = createProfileCashRuntime('annual-cbt', openedOn, s.teams.map(team => ({
    id: `opening:${team.id}`, clubId: team.id, openedOn, amountCents: 100_000_000_000,
    source: { kind: 'approved-standard-budget' as const, plan: 'standard' as const, evidenceRef: 'tax-test-budget' },
  })));
  s.profileCalendar = { year: 2026, date: openedOn, completed: [] };
  const p = developmentClass('tax-player', 2026, 0)[0]!;
  p.id = 'tax-player'; p.teamId = home; p.status = 'active';
  p.profileMinorPayroll = createProfileMinorSigning(s, p, home, signedOn, 0).minorPayroll;
  const salaries = Array.from({ length: years }, (_, i) => ({ season: 2026 + i, amount: annual }));
  p.contract = { teamId: home, kind: 'multiYear', signedIn: 2026, signingBonus: 0, salaries,
    major: { kind: 'major', signedOn, majorSalaryGuaranteed: true, minorAnnualMinimum: 63.6, minorWeekly: 0,
      basis: 'negotiated', term: createProfileContractTerm({ signedOn, salaries, signingBonus: 0 }) } };
  s.players = { [p.id]: p }; s.majorRoster = { reserve: {} };
  for (const team of s.teams) { s.rosters[team.id] = { active: [], futures: [], third: [] }; s.majorRoster.reserve[team.id] = []; }
  s.rosters[home]!.futures.push(p.id); s.majorRoster.reserve[home]!.push(p.id);
  return { s, p, home, other, calendar };
}
function finish(s: ReturnType<typeof fixture>['s'], through: string) {
  for (let date = s.profileCash!.through ? addCalendarDays(s.profileCash!.through, 1) : s.profileCash!.openedOn;
    date <= through; date = addCalendarDays(date, 1)) {
    s.profileCalendar!.date = date; finishProfileCashDay(s, date);
  }
}

it('automatically confirms one annual tax, preserves current cash, then pays on January 21 after a reload', () => {
  let { s, home, calendar } = fixture(); finish(s, calendar.majorClosing);
  const cash = s.profileCash!.cash.clubs[home]!.balanceCents, available = runtimeAcquisitionCash(s.profileCash!, home);
  settleProfileAnnualCbt(s);
  const receipt = s.profileAnnualCbt![2026]!.receipts.find(row => row.clubId === home)!;
  expect(receipt).toMatchObject({ contractAav: 500_000, rate: 0.2, consecutiveOverages: 1 });
  expect(receipt.tax).toBeGreaterThan(50_000);
  expect(s.profileCash!.cash.clubs[home]!.balanceCents).toBe(cash);
  expect(runtimeAcquisitionCash(s.profileCash!, home)).toBe(available - Math.round(receipt.tax * 100_000));
  expect(profileAnnualCbtProblem(s)).toBeNull();
  const once = JSON.stringify(s); settleProfileAnnualCbt(s); expect(JSON.stringify(s)).toBe(once);
  s = JSON.parse(once); finish(s, '2027-01-21');
  expect(s.profileCash!.cash.operations[`cbt-payment:2026:${home}`]).toMatchObject({ status: 'paid', paidOn: '2027-01-21' });
  expect(profileAnnualCbtProblem(s)).toBeNull(); expect(profileCashRuntimeProblem(s.profileCash)).toBeNull();
});

it('allocates the original AAV across actual club days and assigns the next full season to the new club', () => {
  const { s, p, home, other, calendar } = fixture();
  finish(s, '2026-06-30');
  p.teamId = other; p.contract!.teamId = other;
  s.rosters[home]!.futures = []; s.rosters[other]!.futures = [p.id];
  s.majorRoster!.reserve[home] = []; s.majorRoster!.reserve[other] = [p.id];
  finish(s, calendar.majorClosing);
  const rows = profileAnnualCbtRows(s, 2026);
  expect(rows).toHaveLength(2);
  expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBeCloseTo(500_000, 8);
  const totalDays = (Date.parse(calendar.majorClosing) - Date.parse(calendar.majorOpening)) / 86_400_000 + 1;
  const homeDays = (Date.parse('2026-06-30') - Date.parse(calendar.majorOpening)) / 86_400_000 + 1;
  expect(rows.find(row => row.clubId === home)!.amount).toBeCloseTo(500_000 * homeDays / totalDays, 8);
  finish(s, profileFixedMajorPayCalendar(2027).majorClosing);
  const next = profileAnnualCbtRows(s, 2027);
  expect(next).toHaveLength(1); expect(next[0]).toMatchObject({ clubId: other, amount: 500_000 });
});

it('charges a midseason one-year pool contract once on its actual paid fraction', () => {
  const { s, home, calendar } = fixture(780, '2026-07-01', 1); finish(s, calendar.majorClosing);
  const actual = s.profileCash!.payroll[2026]!.players['tax-player']!.totals[`${home}:major`]!.rawNative;
  expect(profileAnnualCbtRows(s, 2026)[0]!.amount).toBeCloseTo(actual, 8);
});

it('accepts ordinary shared-contract floating point amounts at the same cash cents boundary', () => {
  const { s, p, calendar } = fixture(1406.8000000000002); finish(s, calendar.majorClosing);
  const contract = JSON.stringify(p.contract);
  expect(profileAnnualCbtRows(s, 2026)[0]!.amount).toBeCloseTo(1406.8, 8);
  expect(JSON.stringify(p.contract)).toBe(contract);
});

it('detects a changed tax or lost payment obligation and leaves the other leagues untouched', () => {
  const { s, home, calendar } = fixture(); finish(s, calendar.majorClosing); settleProfileAnnualCbt(s);
  const saved = JSON.stringify(s), tax = s.profileAnnualCbt![2026]!.receipts.find(row => row.clubId === home)!;
  tax.tax++;
  expect(profileAnnualCbtProblem(s)).not.toBeNull();
  const missing = JSON.parse(saved) as typeof s;
  delete missing.profileCash!.confirmedObligations![`cbt-payment:2026:${home}`];
  expect(profileAnnualCbtProblem(missing)).not.toBeNull();
  const kbo = createHistoryState('tax-other'); kbo.league = 'kbo';
  const before = JSON.stringify(kbo); settleProfileAnnualCbt(kbo); expect(JSON.stringify(kbo)).toBe(before);
});
