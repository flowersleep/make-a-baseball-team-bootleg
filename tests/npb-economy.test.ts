import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import { firstTeamSupplement } from '../src/league/payroll';
import { broadcastPool, clubReport, demotionCut, gameShares } from '../src/league/finance';
import { clubState, initialClubState, leaguePrice } from '../src/league/fans';
import { staffSalary } from '../src/league/staff';
import type { LeagueState } from '../src/league/state';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });
const fixture = () => buildNpbProfileFixture().snapshot!.state as LeagueState;

it('pays the first-team minimum for actual registration only, without counting injury credits or duplicate live lines', () => {
  const s = fixture(), p = Object.values(s.players)[0]!;
  p.contract!.salaries = [{ season: 2026, amount: 420 }];
  p.career = [{ year: 2026, teamId: p.teamId!, age: 25, days: 135, registeredDays: 75, injuryCreditDays: 60, bat: null, pit: null, war: 0 }];
  s.lines[p.id] = { teamId: p.teamId!, days: 135, registeredDays: 75, lost: 60, bat: null, pit: null };
  expect(firstTeamSupplement(s, p, 2026)).toBe(590);
  p.career[0]!.registeredDays = 180;
  expect(firstTeamSupplement(s, p, 2026)).toBe(1180);
  p.contract!.salaries[0]!.amount = 1600;
  expect(firstTeamSupplement(s, p, 2026)).toBe(0);
  setEra(null);
  p.contract!.salaries[0]!.amount = 420;
  expect(firstTeamSupplement(s, p, 2026)).toBe(0);
});

it('allocates a traded player supplement exactly across recorded employers', () => {
  const s = fixture(), p = Object.values(s.players)[0]!;
  const a = s.teams[0]!.id, b = s.teams[1]!.id;
  p.contract!.salaries = [{ season: 2026, amount: 420 }];
  const parts = [{ teamId: a, days: 1, registeredDays: 1, bat: null, pit: null, war: 0 }, { teamId: b, days: 2, registeredDays: 2, bat: null, pit: null, war: 0 }];
  p.career = [{ year: 2026, teamId: b, age: 25, days: 3, registeredDays: 3, bat: null, pit: null, war: 0, parts }];
  const total = firstTeamSupplement(s, p, 2026);
  expect(total).toBe(24);
  expect(firstTeamSupplement(s, p, 2026, a)).toBe(8);
  expect(firstTeamSupplement(s, p, 2026, a) + firstTeamSupplement(s, p, 2026, b)).toBe(total);
});

it('adds supplements once to reports and keeps private rights independent of the number of clubs', () => {
  const s = fixture(), p = Object.values(s.players)[0]!, id = p.teamId!;
  p.contract!.salaries = [{ season: 2026, amount: 420 }];
  const before = clubReport(s, id, 2026, {});
  p.career = [{ year: 2026, teamId: id, age: 25, days: 75, registeredDays: 75, bat: null, pit: null, war: 0 }];
  const after = clubReport(s, id, 2026, {});
  expect(after.expenses.players - before.expenses.players).toBe(590);
  expect(broadcastPool(2026)).toBe(0);
  expect(after.revenue.broadcast).toBe(60_000 + clubState(s, id).popularity);
  s.teams.push({ ...s.teams[1]!, id: 'extra-club' });
  s.rosters['extra-club'] = { active: [], futures: [], third: [] };
  expect(clubReport(s, id, 2026, {}).revenue.broadcast).toBe(after.revenue.broadcast);
  expect(Object.values(after.expenses).every(Number.isFinite)).toBe(true);
  expect(Object.values(after.revenue).every(Number.isFinite)).toBe(true);
});

it('uses explicit yen prices, staffing and postseason shares, without Korean demotion deductions', () => {
  const s = fixture(), p = Object.values(s.players)[0]!;
  expect(leaguePrice(2026)).toBe(0.32);
  expect(leaguePrice(2040)).toBe(0.32);
  expect(initialClubState(s, p.teamId!).marketing).toBe(10_000);
  expect(staffSalary('manager', 50)).toBe(10_400);
  p.contract!.salaries = [{ season: 2026, amount: 100_000 }];
  s.schedule = [{ id: 'a', home: p.teamId!, away: s.teams[1]!.id, date: '2026-03-27' }, { id: 'b', home: p.teamId!, away: s.teams[1]!.id, date: '2026-09-27' }];
  expect(demotionCut(s, p, 2026)).toBe(0);
  expect(gameShares(s, 'po', 0)).toEqual({ home: 1, away: 0 });
  expect(gameShares(s, 'ks', 3)).toEqual({ home: 0.24, away: 0.24 });
  expect(gameShares(s, 'ks', 4)).toEqual({ home: 0.315, away: 0.315 });
  setEra(null);
  expect(staffSalary('manager', 50)).toBe(65_000);
  expect(demotionCut(s, p, 2026)).toBeGreaterThan(0);
});
