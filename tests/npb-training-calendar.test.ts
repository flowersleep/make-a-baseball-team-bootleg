import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { foundClub } from '../src/league/expansion';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';
import { sendTrip, syncProfileTrips, tripDates } from '../src/league/training';
import { beginProfileSeasonDay, finishProfileSeasonDay, playDay, startSeason } from '../src/league/season';
import { available, chooseActive } from '../src/league/manager';
import { futuresSquad } from '../src/league/futures';
import { exhibitionDate } from '../src/league/exhibition';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });

/** Small administrative organizations: verifies timing/eligibility, not complete simulated game results. */
function fixture(date: string) {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  foundClub(s, { name: 'Test Comets', short: 'Comets', color: '#6255A4', cityId: NPB_CITIES[0]!.id, parentType: 'midsize', parentName: 'Example', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null, profileAssignment: { league: 'central', farmGroup: 'east' } });
  s.phase = 'offseason'; s.pending = null;
  s.offseason = { year: 2026, step: 0, draft: null, released: [], done: [] };
  s.profileCalendar = { year: 2026, date, completed: ['draft:2026', 'development-open:2026', 'development-settled:2026'] };
  const p = Object.values(s.players)[0]!;
  for (const roster of Object.values(s.rosters)) for (const key of ['active', 'futures', 'third'] as const) roster[key] = roster[key].filter((id) => id !== p.id);
  p.teamId = s.user!.teamId; p.status = 'active'; p.proSince = 2026; p.birthday = '2005-01-01';
  p.contract = { teamId: p.teamId, kind: 'standard', signedIn: 2026, signingBonus: 0, salaries: [{ season: 2027, amount: 420 }] };
  s.rosters[p.teamId]!.active.push(p.id);
  s.user!.fund = 5_000_000;
  return { s, p };
}
function openSeason(s: LeagueState, date: string) {
  s.year = 2027; s.offseason = null; s.profileCalendar!.date = date;
  startSeason(s);
}

it('keeps the December plan for a November booking without removing the player before departure', () => {
  const { s, p } = fixture('2026-11-20');
  const roster = JSON.stringify(s.rosters);
  expect(tripDates(s, 'florida')).toEqual({ from: '2026-12-01', until: '2027-01-12' });
  sendTrip(s, p.id, 'florida');
  expect(s.abroad?.[p.id]).toBeUndefined(); expect(s.user!.trips![0]!.result).toBeUndefined();
  syncProfileTrips(s, '2026-11-30');
  expect(s.abroad?.[p.id]).toBeUndefined(); expect(JSON.stringify(s.rosters)).toBe(roster);
  s.profileCalendar!.date = '2026-12-01'; syncProfileTrips(s, '2026-12-01');
  expect(s.abroad?.[p.id]).toBe('2027-01-12'); expect(JSON.stringify(s.rosters)).toBe(roster);
  expect(s.user!.trips![0]!.result).toBeUndefined();
});

it('starts a late winter booking on the real date with the original duration and leaves KBO dates unchanged', () => {
  const { s, p } = fixture('2027-01-20');
  expect(tripDates(s, 'florida')).toEqual({ from: '2027-01-20', until: '2027-03-03' });
  expect(tripDates(s, 'tokyo')).toEqual({ from: '2027-01-20', until: '2027-02-17' });
  sendTrip(s, p.id, 'florida');
  expect(s.abroad?.[p.id]).toBe('2027-03-03'); expect(s.user!.trips![0]!.result).toBeUndefined();
  setEra(null);
  expect(tripDates(s, 'florida')).toEqual({ from: '2026-12-01', until: '2027-01-12' });
  const saved = JSON.stringify(s); syncProfileTrips(s, '2027-04-01');
  expect(JSON.stringify(s)).toBe(saved);
});

it('does not finish training at season setup or let an ongoing winter trainee play spring games', () => {
  const { s, p } = fixture('2027-02-01');
  expect(chooseActive(s, p.teamId!)).toContain(p.id);
  sendTrip(s, p.id, 'florida');
  const before = JSON.stringify(p.hidden.current);
  openSeason(s, '2027-02-10');
  const trip = s.user!.trips![0]!;
  expect(trip.until).toBe('2027-03-15'); expect(s.schedule[0]!.date > trip.until).toBe(true);
  expect(trip.result).toBeUndefined(); expect(JSON.stringify(p.hidden.current)).toBe(before);
  expect(s.abroad?.[p.id]).toBe(trip.until); expect(s.rosters[p.teamId!]!.third).toContain(p.id);
  expect(chooseActive(s, p.teamId!)).not.toContain(p.id); expect(futuresSquad(s, p.teamId!)).not.toContain(p.id);
  const spring = exhibitionDate(s)!; expect(spring).toBeTruthy(); expect(spring < trip.until).toBe(true);
  playDay(s);
  expect(s.profileCalendar!.date).toBe(spring); expect(trip.result).toBeUndefined(); expect(available(s, p.id)).toBe(false);
  expect(s.exhibition!.lines[p.id]).toBeUndefined(); expect(s.futures!.lines[p.id]).toBeUndefined();
  expect(beginProfileSeasonDay(s, trip.until)).toBe(true);
  expect(trip.result).toBeDefined(); expect(s.abroad?.[p.id]).toBeUndefined();
  expect(s.rosters[p.teamId!]!.active).not.toContain(p.id);
});

it('carries a late programme past opening with no games or registered days and settles it once after save/reload', () => {
  const { s, p } = fixture('2027-02-20');
  sendTrip(s, p.id, 'florida'); openSeason(s, '2027-02-21');
  const trip = s.user!.trips![0]!;
  expect(trip.until).toBe('2027-04-03'); expect(trip.until > s.schedule[0]!.date).toBe(true);
  // The catalog fixture has only three administrative samples per club. Give this dated
  // farm series two playable squads rather than asking that fixture to simulate a full league.
  const home = s.user!.teamId, away = s.teams.find((team) => team.id !== home)!.id;
  const farmIds: Record<string, string[]> = {};
  for (const teamId of [home, away]) {
    farmIds[teamId] = [];
    for (let n = 0; n < 18; n++) {
      const player = structuredClone(p), pitcher = n < 6;
      player.id = `${teamId}-training-farm-${n}`; player.teamId = teamId; player.twoWay = false;
      player.role = pitcher ? (n < 3 ? 'SP' : 'RP') : n % 8 === 0 ? 'C' : 'IF';
      player.position = pitcher ? null : (['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'] as const)[n % 8]!;
      player.contract = { teamId, kind: 'standard', signedIn: 2026, signingBonus: 0, salaries: [{ season: 2027, amount: 420 }] };
      const tools = { contact: 50, power: 50, eye: 50, speed: 50, defense: 50, stuff: 50, command: 50, breaking: 50, stamina: 50 };
      player.hidden.current = { ...tools }; player.hidden.potential = { ...tools };
      player.scouting.tools = { ...tools }; player.scouting.futureTools = { ...tools }; player.scouting.current = 50;
      s.players[player.id] = player; s.rosters[teamId]!.futures.push(player.id); farmIds[teamId]!.push(player.id);
    }
  }
  const games = ['2027-03-20', '2027-04-02'].map((date) => ({ id: `training-farm-${date}`, date, home, away }));
  s.futures = { teams: [home, away], schedule: games, next: 0, scores: [], lines: {}, training: {} };
  expect(beginProfileSeasonDay(s, '2027-04-02')).toBe(true); finishProfileSeasonDay(s, '2027-04-02');
  expect(s.futures.scores.map((game) => game.id)).toEqual(games.map((game) => game.id));
  expect(s.futures.next).toBe(games.length);
  for (const teamId of [home, away]) {
    expect(farmIds[teamId]!.some((id) => (s.futures!.lines[id]?.bat?.pa ?? 0) > 0)).toBe(true);
    expect(farmIds[teamId]!.some((id) => (s.futures!.lines[id]?.pit?.outs ?? 0) > 0)).toBe(true);
  }
  expect(Object.values(s.lines).some((line) => (line.registeredDays ?? 0) > 0)).toBe(true);
  expect(trip.result).toBeUndefined(); expect(s.abroad?.[p.id]).toBe(trip.until);
  expect(s.lines[p.id]?.registeredDays ?? 0).toBe(0); expect(s.lines[p.id]?.bat).toBeUndefined();
  expect(s.futures!.lines[p.id]).toBeUndefined(); expect(available(s, p.id)).toBe(false);
  const saved = JSON.parse(JSON.stringify(s)) as LeagueState;
  expect(beginProfileSeasonDay(saved, trip.until)).toBe(true);
  const done = saved.user!.trips![0]!;
  expect(done.result).toBeDefined(); expect(saved.abroad?.[p.id]).toBeUndefined();
  expect(saved.rosters[p.teamId!]!.active).not.toContain(p.id);
  expect(saved.user!.ledger.filter((row) => row.amount === -750)).toHaveLength(1);
  expect(saved.alerts?.filter((row) => row.id === `trip-${done.season}-${p.id}`)).toHaveLength(1);
  const settled = JSON.stringify(saved); syncProfileTrips(saved, trip.until); syncProfileTrips(saved, '2027-04-04');
  expect(JSON.stringify(saved)).toBe(settled);
});
