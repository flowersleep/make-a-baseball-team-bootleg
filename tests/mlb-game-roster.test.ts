import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { buildMlbPerfFixture } from './fixtures/mlb-perf-fixture';
import { playDay, playGame } from '../src/league/season';
import { available, chooseActive, managerLean, rotationFor } from '../src/league/manager';
import { isPitcher } from '../src/league/players';
import { majorActiveProblem, majorRosterProblemText } from '../src/league/profile-major-roster';
import { movePlayer } from '../src/league/entry';
import { makeSave, parseSave, serializeSave } from '../src/save/format';
import { loadSave } from './helpers';
import type { LeagueState } from '../src/league/state';
import { attachSyntheticClosedMlbFinanceHistory } from './fixtures/mlb-finance-history';
import * as injuries from '../src/league/injuries';
import * as life from '../src/league/life';
import { createProfileCashRuntime } from '../src/league/profile-cash-runtime';
import { profileAvailableAcquisitionCash } from '../src/league/profile-cash-state';
import { planProfileGameReserve, commitProfileGameReserve } from '../src/league/profile-mlb-game-roster';
import { designateProfileMlbPlayers, mlbDfaCandidates, pendingMlbDfa, settleProfileMlbDfa } from '../src/league/profile-mlb-dfa';
import { profileMlbCpuAcquisitionCash } from '../src/league/profile-mlb-roster-cash';
import { setSalary } from '../src/league/offseason';
import { mlbTenderDate } from '../src/rules/profiles/mlb-calendar';
import { reviewProfileMlbTenders } from '../src/league/profile-mlb-tender';
import { openMarket, profileFaSigningProblem } from '../src/league/fa';

let restore: () => void;
let base: LeagueState;
beforeAll(() => {
  restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' });
  base = buildMlbPerfFixture(30); base.phase = 'regular';
  // Controlled availability case: exactly thirteen batting-eligible hitters, no two-way cover.
  for (const p of Object.values(base.players)) p.twoWay = false;
  base.profileCalendar = { year: 2026, date: '2026-06-18', closedThrough: '2026-06-17', completed: [] };
  base.marketDone = ['2026-trades'];
  const [a, b, c, d] = ['mlb-chn', 'mlb-ari', 'mlb-pit', 'mlb-col'];
  base.schedule = [
    { id: '2026-regression-1', date: '2026-06-18', home: a!, away: b! },
    { id: '2026-regression-2', date: '2026-06-18', home: c!, away: d! },
    { id: '2026-regression-3', date: '2026-06-19', home: a!, away: c! },
    { id: '2026-regression-4', date: '2026-06-19', home: b!, away: d! },
  ];
}, 30_000);
beforeEach(() => setEra({ league: 'mlb' }));
afterEach(() => vi.restoreAllMocks());
afterAll(() => { setEra(null); restore(); });

function bruiseFive(s: LeagueState, teamId: string): string[] {
  const bats = s.rosters[teamId]!.active.filter(id => !isPitcher(s.players[id]!));
  expect(bats).toHaveLength(13);
  const hurt = bats.slice(0, 5);
  for (const id of hurt) s.injuries[id] = { until: '2026-06-23', days: 5, part: 'test bruise', onList: false, dtd: true };
  expect(bats.filter(id => available(s, id))).toHaveLength(8);
  return hurt;
}
function manual(s: LeagueState, teamId: string): void {
  s.user = { ...loadSave('2.0.76').user!, teamId, entry: 'manual', firstTeamYear: 2026 };
}
function repairManually(s: LeagueState, teamId: string, hurt: string[]): void {
  const callup = s.majorRoster!.reserve[teamId]!.find(id => !s.rosters[teamId]!.active.includes(id) && !isPitcher(s.players[id]!) && available(s, id))!;
  movePlayer(s, hurt[0]!, 'futures');
  movePlayer(s, callup, 'active');
}

function fundClubs(s: LeagueState, date: string, amountCents: number): void {
  s.profileCash = createProfileCashRuntime('roster-cash', date, s.teams.map(({ id }) => ({
    id: `opening:${id}`, clubId: id, openedOn: date, amountCents,
    source: { kind: 'approved-standard-budget', plan: 'standard', evidenceRef: 'test' },
  })));
}

it('uses a funded minimum-salary emergency for just one June vacancy and records its reason', () => {
  const s = structuredClone(base), date = '2026-06-18', club = 'mlb-chn';
  delete s.profileHistory;
  manual(s, 'mlb-col');
  const active = s.rosters[club]!.active.slice(0, 24);
  s.majorRoster!.reserve[club] = [...active];
  setSalary(s.players[active[0]!]!, 2026, 130_000, s);
  const ready = (id: string) => available(s, id);
  fundClubs(s, date, 0);
  expect(planProfileGameReserve(s, club, date, active, ready).additions).toEqual([]);
  fundClubs(s, date, 1_000_000_000);
  const plan = planProfileGameReserve(s, club, date, active, ready);
  expect(plan.additions).toHaveLength(1);
  expect(plan.additions[0]!.overBudget).toBe(true);
  expect(plan.additions[0]!.promoted.contract!.major!.term!.salaries[0]!.amount).toBe(780);
  commitProfileGameReserve(s, club, date, plan);
  expect(s.majorRoster!.reserve[club]).toHaveLength(25);
  expect(s.profileMlbMinimumPromotions).toEqual([{ date, teamId: club, playerId: plan.additions[0]!.player.id, reason: 'active-roster-minimum' }]);
});

it('uses existing release waivers for an injured reserve only when a full CPU list blocks its September minimum', () => {
  const s = structuredClone(base), date = '2026-09-01', club = 'mlb-chn';
  delete s.profileHistory; manual(s, 'mlb-col'); fundClubs(s, date, 4_000_000_000);
  s.profileCalendar!.date = date;
  const reserve = s.majorRoster!.reserve[club]!;
  const healthy = [...reserve.filter(id => isPitcher(s.players[id]!)).slice(0, 14),
    ...reserve.filter(id => !isPitcher(s.players[id]!)).slice(0, 13)];
  s.rosters[club]!.active = healthy;
  for (const id of reserve.filter(id => !healthy.includes(id))) {
    s.injuries[id] = { until: '2026-11-01', days: 70, onList: true, part: 'test' };
    s.players[id]!.contract!.major!.majorSalaryGuaranteed = true;
  }
  const plan = planProfileGameReserve(s, club, date, healthy, id => available(s, id));
  expect(plan.additions).toHaveLength(1); expect(plan.releases).toHaveLength(1);
  const released = plan.releases![0]!, contract = structuredClone(released.contract);
  commitProfileGameReserve(s, club, date, plan);
  expect(s.majorRoster!.reserve[club]).toHaveLength(40);
  expect(chooseActive(s, club, { date })).toHaveLength(28);
  expect(released.contract).toEqual(contract);
  expect(s.profileMlbDfa!.find(row => row.playerId === released.id)).toMatchObject({ release: true, guaranteed: true, status: 'pending' });
});

it('keeps the original guarantee while an eligible reserve player clears outright waivers', () => {
  const s = structuredClone(base), date = '2026-06-18', club = 'mlb-chn';
  manual(s, 'mlb-col');
  s.twelve = { teamId: 'mlb-pit', cityId: 'fixture', founded: 2025, firstTeam: 2026, format: 'two', gm: 'balanced', manager: 'balanced' };
  fundClubs(s, date, 0);
  const p = mlbDfaCandidates(s, club, date, true).find(row => s.rosters[club]!.active.includes(row.id))!;
  const id = p.id;
  p.contract!.major!.majorSalaryGuaranteed = true;
  const contract = structuredClone(p.contract);
  designateProfileMlbPlayers(s, club, date, [p]);
  const row = s.profileMlbDfa![0]!;
  expect(row.guaranteed).toBe(true);
  expect(s.majorRoster!.reserve[club]).not.toContain(id);
  expect(s.rosters[club]!.active).not.toContain(id);
  expect(pendingMlbDfa(s, id)).toBe(true);
  settleProfileMlbDfa(s, date);
  expect(row.status).toBe('pending');
  settleProfileMlbDfa(s, row.bulletin.claimsCloseOn);
  expect(row.status).toBe('outrighted');
  expect(pendingMlbDfa(s, id)).toBe(false);
  expect(p.teamId).toBe(club);
  expect(p.contract).toEqual(contract);
});

it('protects payroll capacity in a CPU offer without posting any movement to actual cash', () => {
  const s = structuredClone(base), date = '2026-06-18', club = 'mlb-chn';
  delete s.profileHistory;
  manual(s, 'mlb-col');
  fundClubs(s, date, 4_000_000_000);
  setSalary(s.players[s.rosters[club]!.active[0]!]!, 2026, 130_000, s);
  const before = structuredClone(s.profileCash);
  expect(profileAvailableAcquisitionCash(s, club)).toBe(40_000);
  expect(profileMlbCpuAcquisitionCash(s, club, date)).toBeLessThan(40_000);
  expect(profileMlbCpuAcquisitionCash(s, club, date, 2026, 1_000)).toBeLessThan(profileMlbCpuAcquisitionCash(s, club, date)!);
  expect(profileMlbCpuAcquisitionCash(s, 'mlb-col', date)).toBe(40_000);
  expect(s.profileCash).toEqual(before);
});

it('non-tenders only unsigned controllable contracts at the deadline and adds them to the open FA market', () => {
  const s = structuredClone(base), date = mlbTenderDate(2026), club = 'mlb-chn';
  expect(date).toBe('2026-11-20');
  delete s.profileHistory;
  manual(s, 'mlb-col');
  fundClubs(s, date, 4_000_000_000);
  s.phase = 'offseason';
  s.profileCalendar!.date = date;
  s.offseason = { year: 2026, step: 0, draft: null, released: [], done: [] };
  const reserve = s.majorRoster!.reserve[club]!;
  for (const id of reserve) {
    const p = s.players[id]!;
    p.service.creditedSeasons = 3;
    p.service.carriedDays = 0;
    p.scouting.current = 72;
    setSalary(p, 2026, 24_000, s);
  }
  const guaranteed = s.players[reserve[0]!]!;
  guaranteed.contract!.major!.majorSalaryGuaranteed = true;
  const unchanged = structuredClone(guaranteed.contract);
  s.offseason.fa = openMarket(s, 2027);
  reviewProfileMlbTenders(s, '2026-11-19');
  expect(s.profileMlbNonTenders).toBeUndefined();
  reviewProfileMlbTenders(s, date);
  const rows = s.profileMlbNonTenders![2026]!.filter(row => row.teamId === club);
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row).toMatchObject({ date, reason: 'mandatory-roster-cash' });
    expect(s.players[row.playerId]).toMatchObject({ status: 'freeAgent', teamId: null });
    expect(s.offseason.fa.talks[row.playerId]).toMatchObject({ free: true, from: club });
  }
  expect(guaranteed.teamId).toBe(club);
  expect(guaranteed.contract).toEqual(unchanged);
  const count = s.offseason.fa.order.length;
  reviewProfileMlbTenders(s, date);
  expect(s.offseason.fa.order).toHaveLength(count);
});

it('keeps minimum roster payroll available before a CPU club signs its first major FA', () => {
  const s = structuredClone(base), club = 'mlb-chn', date = '2026-11-06';
  delete s.profileHistory;
  manual(s, 'mlb-col');
  fundClubs(s, date, 7_000_000_000);
  s.phase = 'offseason';
  s.profileCalendar!.date = date;
  s.offseason = { year: 2026, step: 0, draft: null, released: [], done: [] };
  for (const p of Object.values(s.players)) if (p.teamId === club) { p.teamId = null; p.status = 'freeAgent'; }
  s.rosters[club] = { active: [], futures: [], third: [] };
  s.majorRoster!.reserve[club] = [];
  const p = s.players[s.majorRoster!.reserve['mlb-ari']![0]!]!;
  p.service.creditedSeasons = 6;
  p.scouting.current = 72;
  setSalary(p, 2026, 1_000, s);
  const market = openMarket(s, 2027), talk = market.talks[p.id]!;
  expect(talk).toBeTruthy();
  const before = JSON.stringify(s);
  const offer = { years: 1, annual: 100_000, bonus: 0, options: 0 };
  expect(profileFaSigningProblem(s, market, talk, club, offer, 2027, {}, date)).toBeNull();
  expect(profileFaSigningProblem(s, market, talk, club, { ...offer, annual: 110_000 }, 2027, {}, date)).not.toBeNull();
  expect(JSON.stringify(s)).toBe(before);
});

it('plays both dates when five DTD hitters leave only eight ready and five healthy reserve hitters exist', () => {
  const s = structuredClone(base), home = s.schedule[0]!.home;
  const healthyBats = s.majorRoster!.reserve[home]!.filter(id => !s.rosters[home]!.active.includes(id) && !isPitcher(s.players[id]!));
  // Preserve the real generated reserve list; this fixture has enough existing 40-man depth.
  expect(healthyBats.length).toBeGreaterThanOrEqual(5);
  const hurt = bruiseFive(s, home), reserve = structuredClone(s.majorRoster), players = Object.keys(s.players);
  const contracts = Object.fromEntries(Object.values(s.players).map(p => [p.id, structuredClone(p.contract)]));
  const originalInjury = injuries.rollInjuries;
  const fielded: string[] = [];
  vi.spyOn(injuries, 'rollInjuries').mockImplementation((...args) => { if (args[1].teamId === home) fielded.push(...args[1].batting.map(row => row.id)); originalInjury(...args); });
  playDay(s); playDay(s);
  expect(s.next).toBe(4); expect(s.scores.map(g => g.id)).toEqual(s.schedule.map(g => g.id));
  expect(fielded.some(id => healthyBats.includes(id))).toBe(true);
  expect(fielded.some(id => hurt.includes(id))).toBe(false);
  expect(majorActiveProblem(s, home, s.rosters[home]!.active, '2026-06-19', true)).toBeNull();
  expect(s.majorRoster).toEqual(reserve); expect(Object.keys(s.players)).toEqual(players);
  expect(Object.fromEntries(Object.values(s.players).map(p => [p.id, p.contract]))).toEqual(contracts);
});

it('keeps September registration at 28 during generated history while fielding only healthy hitters', () => {
  const s = structuredClone(base), home = s.schedule[0]!.home, date = '2026-09-18';
  s.profileHistory = { kind: 'simulated', throughYear: 2026 };
  s.profileCalendar = { year: 2026, date, closedThrough: '2026-09-17', completed: [] };
  s.schedule = s.schedule.slice(0, 2).map(g => ({ ...g, date }));
  s.rosters[home]!.active = chooseActive(s, home, { date });
  const bats = s.rosters[home]!.active.filter(id => !isPitcher(s.players[id]!));
  expect(bats).toHaveLength(14);
  const reserveBats = s.majorRoster!.reserve[home]!.filter(id => !isPitcher(s.players[id]!));
  const hurt = [...bats.slice(0, 6), ...reserveBats.filter(id => !bats.includes(id)).slice(0, reserveBats.length - 19)];
  for (const id of hurt) s.injuries[id] = { until: '2026-09-23', days: 5, part: 'test bruise', onList: false, dtd: true };
  expect(reserveBats.filter(id => available(s, id))).toHaveLength(13);
  const reserve = structuredClone(s.majorRoster), fielded: string[] = [];
  const original = injuries.rollInjuries;
  vi.spyOn(injuries, 'rollInjuries').mockImplementation((...args) => {
    if (args[1].teamId === home) fielded.push(...args[1].batting.map(row => row.id));
    original(...args);
  });
  playDay(s);
  expect(s.scores).toHaveLength(2);
  expect(s.rosters[home]!.active).toHaveLength(28);
  expect(majorActiveProblem(s, home, s.rosters[home]!.active, date, true)).toBeNull();
  expect(s.majorRoster).toEqual(reserve);
  expect(fielded.some(id => hurt.includes(id))).toBe(false);
});

it('leaves a manual roster and game cursor unchanged until a legal user move, then resumes the same date', () => {
  const s = structuredClone(base), home = s.schedule[0]!.home;
  manual(s, home); const hurt = bruiseFive(s, home), roster = structuredClone(s.rosters[home]);
  const dayEvents = vi.spyOn(life, 'lifeDay');
  expect(() => playDay(s)).toThrow(majorRosterProblemText({ kind: 'unavailable' }));
  expect(s.rosters[home]).toEqual(roster); expect(s.next).toBe(0); expect(s.scores).toEqual([]);
  expect(s.rotation).toEqual({}); expect(s.countedThrough).toBeNull(); expect(dayEvents).not.toHaveBeenCalled();
  expect(s.profileCalendar!.closedThrough).toBe('2026-06-17');
  repairManually(s, home, hurt);
  playDay(s);
  expect(s.next).toBe(2); expect(s.scores).toHaveLength(2); expect(dayEvents).toHaveBeenCalledTimes(1);
  expect(s.profileCalendar!.closedThrough).toBe('2026-06-18');
});

it('persists a partially played day and never repeats daily events, completed games or rotations after save/load', () => {
  const s = structuredClone(base), user = s.schedule[1]!.home;
  manual(s, user);
  const dayEvents = vi.spyOn(life, 'lifeDay');
  const original = injuries.rollInjuries;
  let hurt: string[] = [];
  vi.spyOn(injuries, 'rollInjuries').mockImplementation((...args) => {
    original(...args);
    if (!hurt.length) hurt = bruiseFive(args[0], user);
  });
  expect(() => playDay(s)).toThrow(majorRosterProblemText({ kind: 'unavailable' }));
  expect(s.next).toBe(1); expect(s.scores).toHaveLength(1);
  expect(s.profileCalendar!.completed).toContain('regular-day:2026-06-18');
  expect(s.profileCalendar!.closedThrough).toBe('2026-06-17');
  const score = structuredClone(s.scores[0]), firstRotations = Object.fromEntries([s.schedule[0]!.home, s.schedule[0]!.away].map(id => [id, s.rotation[id]]));
  expect(s.rotation[user]).toBeUndefined(); expect(dayEvents).toHaveBeenCalledTimes(1);
  attachSyntheticClosedMlbFinanceHistory(s); // A valid current-version accounting fixture for this codec case.
  const loaded = parseSave(serializeSave(makeSave(s.seed, [], { at: { year: s.year, phase: 'regularSeason' }, state: s }))).snapshot!.state as LeagueState;
  repairManually(loaded, user, hurt);
  playDay(loaded);
  expect(loaded.next).toBe(2); expect(loaded.scores).toHaveLength(2); expect(loaded.scores[0]).toEqual(score);
  expect(Object.fromEntries([loaded.schedule[0]!.home, loaded.schedule[0]!.away].map(id => [id, loaded.rotation[id]]))).toEqual(firstRotations);
  expect(dayEvents).toHaveBeenCalledTimes(1);
  expect(loaded.profileCalendar!.closedThrough).toBe('2026-06-18');
  expect(loaded.profileCalendar!.completed.filter(key => key === 'regular-day:2026-06-18')).toHaveLength(1);
});

it('does not commit starter rotation when an unexpected match-input failure reaches playGame', () => {
  const s = structuredClone(base), [home, away] = s.teams.map(t => t.id);
  bruiseFive(s, home!);
  expect(playGame(s, home!, away!, 'unplayable', '2026-06-18', null)).toBeNull();
  expect(s.rotation).toEqual({}); expect(s.next).toBe(0); expect(s.scores).toEqual([]);
});

it('reselects a CPU rotation when all five chosen starters are hurt even though healthy relievers remain', () => {
  const s = structuredClone(base), home = s.schedule[0]!.home;
  const rotation = rotationFor(s, s.rosters[home]!.active, managerLean(s, home).prefer);
  expect(rotation).toHaveLength(5);
  for (const p of rotation) s.injuries[p.id] = { until: '2026-06-23', days: 5, part: 'test bruise', onList: false, dtd: true };
  expect(s.rosters[home]!.active.some(id => isPitcher(s.players[id]!) && available(s, id))).toBe(true);
  playDay(s);
  expect(s.next).toBe(2); expect(s.scores).toHaveLength(2);
  expect(rotationFor(s, s.rosters[home]!.active, managerLean(s, home).prefer).some(p => available(s, p.id))).toBe(true);
});

it.each(['2026-06-18', '2026-06-17'])('clears an injury expiring on %s before a manual availability check without changing the roster', until => {
  const s = structuredClone(base), home = s.schedule[0]!.home;
  manual(s, home); const hurt = bruiseFive(s, home);
  s.injuries[hurt[0]!]!.until = until;
  const active = [...s.rosters[home]!.active];
  const original = injuries.rollInjuries;
  const participants: string[] = [];
  vi.spyOn(injuries, 'rollInjuries').mockImplementation((...args) => {
    if (args[1].teamId === home) participants.push(...args[1].batting.map(row => row.id));
    original(...args);
  });
  playDay(s);
  expect(s.next).toBe(2); expect(s.scores).toHaveLength(2);
  expect(participants).toContain(hurt[0]);
  expect(s.rosters[home]!.active).toEqual(active);
  expect(s.injuries[hurt[0]!]).toBeUndefined();
});
