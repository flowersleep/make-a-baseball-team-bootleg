import { afterAll, beforeAll, expect, it } from 'vitest';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { createHistoryState } from '../src/league/history';
import { developmentClass } from '../src/leagues/us/player-supply';
import { createProfileMinorSigning } from '../src/league/profile-service-contracts';
import { createProfileCashRuntime } from '../src/league/profile-cash-runtime';
import { executeProfileTrade, profileTradeProblem } from '../src/league/profile-trade';
import { profileCashRuntimeProblem } from '../src/league/profile-cash-runtime-validation';
import { finishProfileCashDay } from '../src/league/profile-cash-state';
import { addCalendarDays } from '../src/league/profile-calendar';
import { acceptProfileScheduledCash } from '../src/league/profile-cash-scheduled';
import { profileRule5RequiresActive } from '../src/league/profile-mlb-rule5-roster';
import { designateProfileMlbPlayers } from '../src/league/profile-mlb-dfa';
import type { Player } from '../src/model/types';

let restore: () => void, template: Player;
beforeAll(() => {
  restore = registerProfileForTest(MLB_PROFILE);
  setEra({ league: 'mlb' });
  template = developmentClass('trade-cash-template', 2026, 0).find(p => p.position)!;
});
afterAll(() => { setEra(null); restore(); });

function fixture(count = 1) {
  setEra({ league: 'mlb' });
  const s = createHistoryState('trade-cash-boundary');
  s.year = 2026; s.phase = 'regular'; s.teams = s.teams.slice(0, 2);
  s.profileHistory = { kind: 'simulated', throughYear: 2025 };
  s.profileCalendar = { year: 2026, date: '2026-06-01', completed: [] };
  s.players = {}; s.rosters = {}; s.majorRoster = { reserve: {} };
  s.profileCash = createProfileCashRuntime('trade-cash', '2026-06-01', s.teams.map(t => ({
    id: `opening:${t.id}`, clubId: t.id, openedOn: '2026-06-01', amountCents: 7_000_000_000,
    source: { kind: 'approved-standard-budget', plan: 'standard', evidenceRef: 'test-only' },
  })));
  for (const t of s.teams) {
    const ids: string[] = [];
    for (let index = 0; index < count; index++) {
      const p = structuredClone(template);
      p.id = `${t.id}:${index}`; p.teamId = t.id; p.status = 'active'; p.career = [];
      const signing = createProfileMinorSigning(s, p, t.id, '2026-06-01', 0);
      p.contract = signing.contract; p.profileMinorPayroll = signing.minorPayroll;
      s.players[p.id] = p; ids.push(p.id);
    }
    s.rosters[t.id] = { active: [], futures: ids, third: [] };
    s.majorRoster.reserve[t.id] = [...ids];
  }
  const [a, b] = s.teams.map(t => t.id) as [string, string];
  return { s, a, b, give: [`${a}:0`], get: [`${b}:0`] };
}

it('posts CPU-to-CPU cash to both actual accounts and the monthly statement', () => {
  const { s, a, b, give, get } = fixture(40);
  expect(executeProfileTrade(s, a, b, give, get, 100)).toBe(true);
  expect(s.profileCash!.cash.clubs[a]!.balanceCents).toBe(6_990_000_000);
  expect(s.profileCash!.cash.clubs[b]!.balanceCents).toBe(7_010_000_000);
  expect(s.profileCash!.months[`2026-06:${a}`]!.outflowCents).toBe(10_000_000);
  expect(s.profileCash!.months[`2026-06:${b}`]!.inflowCents).toBe(10_000_000);
  for (const [club, incoming, outgoing] of [[a, get[0], give[0]], [b, give[0], get[0]]] as const) {
    expect(s.majorRoster!.reserve[club]!).toHaveLength(40);
    expect(s.majorRoster!.reserve[club]!).toContain(incoming);
    expect(s.majorRoster!.reserve[club]!).not.toContain(outgoing);
    expect(s.players[incoming!]!.contract!.teamId).toBe(club);
  }
  expect(profileCashRuntimeProblem(s.profileCash)).toBeNull();
  const saved = JSON.stringify(s);
  expect(() => executeProfileTrade(s, a, b, give, get, 100)).toThrow();
  expect(JSON.stringify(s)).toBe(saved);
});

it('subtracts existing obligations and leaves all ownership and cash untouched on rejection', () => {
  const { s, a, b, give, get } = fixture();
  acceptProfileScheduledCash(s.profileCash!, '2026-06-01', [{
    id: 'signed-bonus', kind: 'payment', basis: 'actual', category: 'fa-signing-bonus', evidenceRef: 'signed-term',
    accountingYear: 2026, date: '2026-07-01', fromClubId: a, amountCents: 6_999_000_000,
    admission: 'obligation', consumeReservationIds: ['signed-bonus'],
  }]);
  const before = JSON.stringify(s);
  expect(profileTradeProblem(s, a, b, give, get, 11)).not.toBeNull();
  expect(() => executeProfileTrade(s, a, b, give, get, 11)).toThrow();
  expect(JSON.stringify(s)).toBe(before);
  expect(executeProfileTrade(s, a, b, give, get, 10)).toBe(true);
});

it('checks the paying side for negative cash and mirrors the user account exactly once', () => {
  const { s, a, b, give, get } = fixture();
  s.user = { teamId: a, fund: 70_000 } as NonNullable<typeof s.user>;
  expect(executeProfileTrade(s, a, b, give, get, -125)).toBe(true);
  expect(s.user.fund).toBe(70_125);
  expect(s.profileCash!.cash.clubs[b]!.balanceCents).toBe(6_987_500_000);
  expect(profileCashRuntimeProblem(s.profileCash)).toBeNull();
});

it('checks final 40-man capacity and rejects duplicate players or pending DFA atomically', () => {
  const { s, a, b, give, get } = fixture(40);
  let before = JSON.stringify(s);
  expect(() => executeProfileTrade(s, a, b, give, [], 10)).toThrow();
  expect(() => executeProfileTrade(s, a, b, [...give, ...give], get)).toThrow();
  expect(JSON.stringify(s)).toBe(before);
  designateProfileMlbPlayers(s, a, '2026-06-01', [s.players[give[0]!]!]);
  before = JSON.stringify(s);
  expect(() => executeProfileTrade(s, a, b, give, get)).toThrow();
  expect(JSON.stringify(s)).toBe(before);
});

it('carries a Rule 5 hold to the receiving active roster and counts activity before a trade', () => {
  const { s, a, b, give, get } = fixture();
  s.profileMlbRule5Holds = { [give[0]!]: { from: 'original', to: a, selectedOn: '2025-12-10' } };
  s.rosters[a]!.active = [...give]; s.rosters[a]!.futures = [];
  expect(executeProfileTrade(s, a, b, give, get)).toBe(true);
  expect(s.profileMlbRule5Holds[give[0]!]!.to).toBe(b);
  expect(s.rosters[b]!.active).toEqual(give);
  expect(s.rosters[b]!.futures).not.toContain(give[0]);
  expect(profileRule5RequiresActive(s, give[0]!, '2026-10-01')).toBe(true);
  const player = s.players[give[0]!]!;
  player.career.push({ year: 2026, teamId: a, age: 23, days: 90, registeredDays: 90, bat: null, pit: null, war: 0 });
  expect(profileRule5RequiresActive(s, player.id, '2027-03-26')).toBe(false);
  player.career[0]!.registeredDays = 89;
  expect(profileRule5RequiresActive(s, player.id, '2027-03-26')).toBe(true);
});

it('splits payroll ownership at the first open day and preserves the completed salary evidence', () => {
  const { s, a, b, give, get } = fixture();
  for (let date = '2026-06-01'; date <= '2026-06-14'; date = addCalendarDays(date, 1)) finishProfileCashDay(s, date);
  s.profileCalendar!.date = '2026-06-14'; // UI still displays the completed day.
  const prior = structuredClone(s.profileCash!.payroll[2026]!.players[give[0]!]!);
  executeProfileTrade(s, a, b, give, get, 1);
  const payment = Object.values(s.profileCash!.cash.operations).find(row => row.request.category === 'trade')!;
  expect(payment.request.date).toBe('2026-06-15');
  expect(s.profileCash!.payroll[2026]!.players[give[0]!]!).toEqual(prior);
  finishProfileCashDay(s, '2026-06-15');
  const segments = s.profileCash!.payroll[2026]!.players[give[0]!]!.segments;
  expect(segments[0]).toMatchObject({ from: '2026-06-01', through: '2026-06-14', assignment: { teamId: a } });
  expect(segments.at(-1)).toMatchObject({ from: '2026-06-15', through: '2026-06-15', assignment: { teamId: b } });
  expect(profileCashRuntimeProblem(s.profileCash)).toBeNull();
});


it('lets a cash-poor user negotiate a player-only exchange without allowing cash spending', async () => {
  const { checkTrade } = await import('../src/league/trade');
  const { loadSave } = await import('./helpers');
  const { s, a, b } = fixture(40);
  const give = [`${a}:39`], get = [`${b}:39`];
  for (const id of [...give, ...get]) s.players[id]!.proSince = 2020;
  s.user = { ...loadSave('2.0.76').user!, teamId: a, fund: 70_000 };
  s.schedule = [{ id: 'trade-day', date: '2026-06-01', home: a, away: b }]; s.next = 0;
  const before = checkTrade(s, b, give, get);
  // Acceptance can depend on the CPU valuation; cash must not change that valuation.
  expect(before.problem).toBeNull();
  s.user.fund = -100;
  expect(checkTrade(s, b, give, get)).toEqual(before);
  expect(checkTrade(s, b, give, get, { cashOut: 100 }).problem).not.toBeNull();
});
