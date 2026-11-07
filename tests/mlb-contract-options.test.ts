import { afterEach, beforeEach, expect, it } from 'vitest';
import { setEra } from '../src/league/era';
import { createHistoryState } from '../src/league/history';
import { settleClubOptions, settlePeriodOptions } from '../src/league/fa';
import { keepValue } from '../src/league/players';
import { createProfileContractTerm, profileContractAnnual, profileGuaranteedContractAav } from '../src/league/profile-contract-term';
import { profileServiceContractQuote } from '../src/league/profile-service-contracts';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { registerProfileForTest } from '../src/rules/profile';
import { makeSave, parseSave, serializeSave } from '../src/save/format';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';
import { attachSyntheticClosedMlbFinanceHistory } from './fixtures/mlb-finance-history';

let restore: () => void;
beforeEach(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' }); });
afterEach(() => { restore(); setEra(null); });

/** One-player administrative fixture; no complete history, game or roster is claimed. */
function fixture(holder: 'club' | 'player', user = false) {
  const source = buildNpbProfileFixture().snapshot!.state as LeagueState;
  const p = Object.values(source.players).sort((a, b) => keepValue(b, 2028) - keepValue(a, 2028))[0]!;
  const s = createHistoryState('contract-option-term');
  s.year = 2028; s.profileCalendar = { year: 2028, date: '2028-11-09', completed: [] };
  const teamId = s.teams[0]!.id;
  p.teamId = teamId; p.proSince = 2018; p.birthday = '1998-01-01';
  p.scouting.current = 60; p.service.creditedSeasons = 6; p.service.carriedDays = 0;
  p.profileMinorPayroll = { level: 'AAA', firstSignedOn: '2018-07-15', firstSignedBasis: 'historical-S15' };
  const salaries = [{ season: 2027, amount: 10_000 }, { season: 2028, amount: 12_000 }];
  p.contract = { teamId, kind: 'freeAgent', signedIn: 2026, signingBonus: 900, salaries,
    fa: { years: 2, options: 0, incentive: 'games', paid: [], extra: { holder, years: 2, annual: 20_000 } },
    major: { kind: 'major', signedOn: '2026-11-18', majorSalaryGuaranteed: true, minorAnnualMinimum: 127.1, minorWeekly: 0, basis: 'negotiated',
      term: createProfileContractTerm({ signedOn: '2026-11-18', salaries, signingBonus: 900 }) } };
  s.players = { [p.id]: p }; s.rosters[teamId]!.active = [p.id]; s.majorRoster = { reserve: { [teamId]: [p.id] } };
  if (user) s.user = { teamId, fund: 70_000, log: [], ledger: [], settings: {} } as unknown as NonNullable<LeagueState['user']>;
  return { s, p };
}

it('records exercised user club-option years without charging the original bonus again', () => {
  const { s, p } = fixture('club', true);
  const past = structuredClone(p.contract!.salaries), fund = s.user!.fund;
  settleClubOptions(s, [p.id], [p.id], 2029);
  expect(p.contract!.salaries.slice(0, 2)).toEqual(past);
  expect(p.contract!.major!.term).toMatchObject({ signedOn: '2028-11-09', firstSeason: 2029, lastSeason: 2030, signingBonus: 0 });
  expect(p.contract!.fa!.extra).toBeUndefined();
  expect(profileGuaranteedContractAav(p.contract, 2029)).toBe(20_000);
  expect(profileServiceContractQuote(s, p, 2030)).toMatchObject({ kind: 'guaranteed', annual: 20_000 });
  expect(s.user!.fund).toBe(fund);
  expect(s.user!.ledger).toEqual([]);
});

it('uses the same explicit term for a player-held option and preserves it through the real save codec', () => {
  const { s, p } = fixture('player');
  settlePeriodOptions(s, 2029);
  expect(profileContractAnnual(p.contract, 2029)).toBe(20_000);
  expect(profileGuaranteedContractAav(p.contract, 2030)).toBe(20_000);
  attachSyntheticClosedMlbFinanceHistory(s); // Explicit test-only financial evidence, not a production repair.
  const save = makeSave(s.seed, [], { at: { year: s.year, phase: 'offseason' }, state: s }, new Date('2026-11-07T00:00:00Z'));
  const text = serializeSave(save);
  const loaded = parseSave(text).snapshot!.state as LeagueState;
  expect(profileContractAnnual(loaded.players[p.id]!.contract, 2030)).toBe(20_000);
  const before = structuredClone(s);
  settlePeriodOptions(s, 2029);
  expect(s).toEqual(before);
});

it('keeps the original CPU club-option decision and leaves declined options outside the guarantee', () => {
  const { s, p } = fixture('club');
  expect(keepValue(p, 2029)).toBeGreaterThanOrEqual(45);
  p.contract!.fa!.extra!.annual = 1_000;
  settlePeriodOptions(s, 2029);
  expect(profileContractAnnual(p.contract, 2029)).toBe(1_000);
  const declined = fixture('player');
  declined.p.contract!.fa!.extra!.annual = 1_000;
  const originalTerm = structuredClone(declined.p.contract!.major!.term);
  settlePeriodOptions(declined.s, 2029);
  expect(declined.p.contract!.major!.term).toEqual(originalTerm);
  expect(profileContractAnnual(declined.p.contract, 2029)).toBeUndefined();
  expect(declined.p.service.optionFree).toBe(2028);
});

it('rejects missing option agreement evidence before changing a contract or recording user success', () => {
  const { s, p } = fixture('club', true);
  delete p.contract!.major!.term;
  const before = structuredClone(s);
  expect(() => settleClubOptions(s, [p.id], [p.id], 2029)).toThrow('Missing explicit');
  expect(s).toEqual(before);
});
