import { afterEach, expect, it, vi } from 'vitest';
import { absLevel, framingWeight } from '../src/league/board';
import { setEra, withEra } from '../src/league/era';
import { registerProfileForTest } from '../src/rules/profile';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { playGame, finishProfileSeasonDay } from '../src/league/season';
import { playExhibitionDay } from '../src/league/exhibition';
import { allStarDay } from '../src/league/allstar';
import { ALL_STAR } from '../src/league/tuning';
import { profileFraming } from '../src/league/profile-umpiring';
import type { LeagueState } from '../src/league/state';
import * as manager from '../src/league/manager';
import * as engine from '../src/league/engine/game';
import type { TeamIn } from '../src/league/engine/types';
import { applyLocale } from '../src/i18n/runtime';
import { npbHelp } from '../src/ui/profile-help';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';

afterEach(async () => { vi.restoreAllMocks(); setEra(null); vi.unstubAllEnvs(); await applyLocale('ko', false); });
const npb = () => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); };

it('keeps the fixed Japanese human-umpire policy across years and stale saved ABS changes', () => {
  npb();
  const saved = { league: 'npb' as const, board: { changes: [{ from: 2026, item: 'abs', value: 2 }] } };
  const before = JSON.stringify(saved);
  // Even a future board-enabled profile cannot accidentally override its fixed pitch-call policy.
  const restore = registerProfileForTest({ ...NPB_PROFILE, board: { ruleChanges: true } });
  try {
    setEra(saved);
    for (const year of [1982, 2026, 2027, 2050]) {
      expect(absLevel(year)).toBe(0);
      expect(framingWeight(year)).toBe(1);
    }
    expect(JSON.stringify(saved)).toBe(before);
    expect(withEra(null, () => framingWeight(2026))).toBe(0);
    expect(framingWeight(2026)).toBe(1);
  } finally { restore(); }
});

it('preserves Korean historical, modern and board-controlled pitch calls', () => {
  setEra(null);
  expect(absLevel(2026)).toBe(2); expect(framingWeight(2026)).toBe(0);
  setEra({ historical: true });
  expect(absLevel(2023)).toBe(0); expect(framingWeight(2023)).toBe(1);
  expect(absLevel(2024)).toBe(2);
  setEra({ board: { changes: [{ from: 2027, item: 'abs', value: 1 }, { from: 2028, item: 'abs', value: 0 }] } });
  expect(framingWeight(2026)).toBe(0);
  expect(framingWeight(2027)).toBe(0.5);
  expect(framingWeight(2028)).toBe(1);
});

const team = (teamId: string): TeamIn => ({
  teamId,
  lineup: (['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'] as const).map((pos, i) => ({
    id: `${teamId}-${i}`, bats: 'R', contact: 50, power: 50, eye: 50, speed: 50, defense: 50, pos, ...(pos === 'C' ? { frame: 80 } : {}),
  })),
  starter: { id: `${teamId}-sp`, throws: 'R', stuff: 50, command: 50, breaking: 50, stamina: 60, pitchLimit: 100 },
  bullpen: Array.from({ length: 5 }, (_, i) => ({ id: `${teamId}-r${i}`, throws: 'R', stuff: 50, command: 50, breaking: 50, stamina: 40, pitchLimit: 30, role: 'MU' })),
});

it('passes the selected framing weight through the actual regular-game engine entry point', () => {
  npb();
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.phase = 'regular';
  vi.spyOn(manager, 'matchInputs').mockReturnValue({ home: team('npb-p01'), away: team('npb-c01') });
  const simulate = vi.spyOn(engine, 'simulateGame');
  const result = playGame(s, 'npb-p01', 'npb-c01', 'npb-human-calls', '2026-04-01', 12);
  expect(result).not.toBeNull();
  expect(simulate).toHaveBeenCalledOnce();
  expect(simulate.mock.calls[0]![0].framing).toBe(1);
});

it('explains the human-umpire game model in Korean, English and Japanese', async () => {
  npb();
  for (const locale of ['ko', 'en', 'ja'] as const) {
    await applyLocale(locale, false);
    const help = npbHelp('umpiring');
    expect(help.title).not.toBe('');
    expect(help.body.join(' ')).toContain('2026');
    expect(help.body.join(' ')).toContain('1');
    expect(help.body.join(' ')).not.toMatch(/\{\w+\}/);
    if (locale !== 'ko') expect(help.body.join(' ')).not.toMatch(/[가-힣]/);
  }
});


it('adds no options to legacy direct game calls, even when Korean historical framing is active', () => {
  setEra({ historical: true });
  expect(framingWeight(2023)).toBe(1);
  expect(profileFraming(2023)).toEqual({});
  expect(profileFraming(2026)).toEqual({});
  npb();
  expect(profileFraming(2026)).toEqual({ framing: 1 });
});

it.each(['npb', 'kbo'] as const)('passes only the explicit %s umpiring policy into the real exhibition entry point', (league) => {
  npb();
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.phase = 'regular';
  const date = '2026-03-20', game = { id: '2026-ex-framing', date, home: 'npb-p01', away: 'npb-c01' };
  s.exhibition = { year: 2026, games: [game], next: 0, scores: [], lines: {}, boxes: {} };
  vi.spyOn(manager, 'matchInputs').mockReturnValue({ home: team(game.home), away: team(game.away) });
  if (league === 'kbo') setEra({ historical: true });
  const stop = new Error('captured exhibition input');
  const simulate = vi.spyOn(engine, 'simulateGame').mockImplementation(() => { throw stop; });
  expect(() => playExhibitionDay(s, () => {})).toThrow(stop);
  expect(simulate).toHaveBeenCalledOnce();
  const input = simulate.mock.calls[0]![0];
  expect(input.gameId).toBe(game.id);
  if (league === 'npb') expect(input.framing).toBe(1);
  else expect(Object.hasOwn(input, 'framing')).toBe(false);
});

it('passes human framing into the actual profile farm-day engine call', () => {
  npb();
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.phase = 'regular';
  const date = '2026-04-01', game = { id: '2026-farm-framing', date, home: 'npb-p01', away: 'npb-c01' };
  s.futures = { teams: [game.home, game.away], schedule: [game], next: 0, scores: [], lines: {}, training: {} };
  s.profileCalendar = { year: 2026, date, completed: [] };
  vi.spyOn(manager, 'matchInputs').mockReturnValue({ home: team(game.home), away: team(game.away) });
  const stop = new Error('captured farm input');
  const simulate = vi.spyOn(engine, 'simulateGame').mockImplementation(() => { throw stop; });
  expect(() => finishProfileSeasonDay(s, date)).toThrow(stop);
  expect(simulate).toHaveBeenCalledOnce();
  expect(simulate.mock.calls[0]![0]).toMatchObject({ gameId: game.id, framing: 1 });
});

it.each(['npb', 'kbo'] as const)('passes only the explicit %s umpiring policy into the actual All-Star game call', (league) => {
  npb();
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.phase = 'regular';
  const players = Object.values(s.players).slice(0, 4);
  players.forEach((p, i) => { p.role = i % 2 ? 'OF' : 'SP'; });
  s.allStar = { year: 2026, sides: Object.fromEntries(s.teams.map((club, i) => [club.id, i < 6 ? 'dream' : 'nanum'])),
    candidates: players.map((p, i) => ({ id: p.id, teamId: p.teamId!, side: i < 2 ? 'dream' : 'nanum', spot: i % 2 ? 'OF' : 'SP', fans: 0, players: 0 })),
    counted: '2026-07-05', tallies: ALL_STAR.dates.tallies.map((md) => `2026-${md}`), elected: players.map((p) => p.id),
    squads: { dream: players.slice(0, 2).map((p) => p.id), nanum: players.slice(2).map((p) => p.id) } };
  vi.spyOn(manager, 'lineupFor').mockReturnValue(team('allstar').lineup);
  vi.spyOn(manager, 'armIn').mockImplementation((p) => ({ ...team('allstar').starter, id: p.id }));
  if (league === 'kbo') setEra({ historical: true });
  const stop = new Error('captured All-Star input');
  const simulate = vi.spyOn(engine, 'simulateGame').mockImplementation(() => { throw stop; });
  expect(() => allStarDay(s, '2026-07-13')).toThrow(stop);
  expect(simulate).toHaveBeenCalledOnce();
  const input = simulate.mock.calls[0]![0];
  expect(input.gameId).toBe('2026-allstar');
  if (league === 'npb') expect(input.framing).toBe(1);
  else expect(Object.hasOwn(input, 'framing')).toBe(false);
});
