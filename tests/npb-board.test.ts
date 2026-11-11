import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as draftroom from '../src/draftroom';
import { boardValue, setEra, setEraBoard, withEra } from '../src/league/era';
import { BOARD_ITEMS, boardDecision, boardLeagues, boardMeets, checkRule, committeeMotions, holdMeeting, items, ownMotions, resolveBoard, setBoardOn, setRule, type BoardItem, type BoardMotion, type BoardRecord } from '../src/league/board';
import { firstTeamIds, type LeagueSide, type LeagueState, type UserClub } from '../src/league/state';
import { sidesOf } from '../src/league/twelve';
import { makeSchedule } from '../src/league/schedule';
import { rulesFor } from '../src/rules/history';
import { boardRulesAvailable, profileOf, registerProfileForTest } from '../src/rules/profile';
import { faSeasonsFor } from '../src/league/offseason';
import { foundClub } from '../src/league/expansion';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { vi.restoreAllMocks(); setEra(null); vi.unstubAllEnvs(); });

const motion: BoardMotion = { item: 'firstTeam', now: 31, value: 30, by: null, push: 0.5 };
function fixture(): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  const record: BoardRecord = { ...motion, year: 2025, votes: { 'npb-c01': 'yes' }, yes: 12, need: 8, passed: true };
  s.board = { on: true, since: 2025, log: [record], changes: [
    { from: 2026, item: 'firstTeam', value: 30 }, { from: 2026, item: 'rosterLimit', value: 65 },
    { from: 2026, item: 'faSeasons', value: 9 }, { from: 2026, item: 'games', value: 128 },
    { from: 2026, item: 'draftRounds', value: 13 }, { from: 2026, item: 'twoLeagues', value: 0 },
    { from: 2026, item: 'lottery', value: 1 }, { from: 2026, item: 'threeBatter', value: 1 },
  ] };
  s.user = { teamId: 'npb-c01', firstTeamYear: 2026 } as UserClub;
  setEra(s);
  return s;
}

it('ignores unsupported saved changes without erasing them, including context switches and direct era updates', () => {
  const s = fixture(), before = JSON.stringify(s);
  for (const item of Object.keys(BOARD_ITEMS) as BoardItem[]) expect(boardValue(item, 2027)).toBeUndefined();
  expect(rulesFor(2027)).toMatchObject({ firstTeam: { registered: 31, active: 26 }, rosterLimit: 70, gamesPerClub: 143, draftRounds: 10 });
  const player = Object.values(s.players)[0]!;
  player.origin.entryCategory = 'college'; player.proSince = 2015;
  expect(faSeasonsFor(player, 2027)).toBe(7);
  // The historical board data is still serialized exactly as before the reads.
  expect(JSON.stringify(s.board)).toBe(JSON.stringify(JSON.parse(before).board));
  expect(withEra({ board: { changes: s.board!.changes } }, () => boardValue('firstTeam', 2027))).toBe(30);
  expect(boardValue('firstTeam', 2027)).toBeUndefined();
  setEraBoard([{ from: 0, item: 'firstTeam', value: 27 }]);
  expect(boardValue('firstTeam')).toBeUndefined();
  expect(JSON.stringify(s.board)).toBe(JSON.stringify(JSON.parse(before).board));
});

it('skips automatic motions, votes and side effects before drawing any board random numbers', () => {
  const s = fixture(), before = JSON.stringify(s);
  const random = vi.spyOn(draftroom, 'rng');
  expect(boardMeets(s, 2026)).toBe(false);
  expect(boardDecision(s, 2026)).toBeNull();
  expect(items(s, 2027)).toEqual([]);
  expect(committeeMotions(s, 2026)).toEqual([]);
  expect(ownMotions(s, 2026, [])).toEqual([]);
  // An old pending decision or a direct internal call cannot bypass the guard.
  holdMeeting(s, 2026, [motion]);
  expect(random).not.toHaveBeenCalled();
  expect(JSON.stringify(s)).toBe(before);
});

it('rejects manual edits and activation while preserving saved votes and changes', () => {
  const s = fixture();
  s.board!.on = false;
  const before = JSON.stringify(s);
  expect(checkRule(s, 'firstTeam', 30)).not.toBeNull();
  setRule(s, 'firstTeam', 30); setRule(s, 'twoLeagues', 0); setBoardOn(s, true);
  expect(JSON.stringify(s)).toBe(before);
  delete s.board;
  setBoardOn(s, true);
  expect(s.board).toBeUndefined();
});

it('can finish an already pending legacy board decision without replaying its changes', () => {
  const s = fixture(), before = JSON.stringify(s.board);
  s.offseason = { year: 2026, step: 0, draft: null, released: [], done: [] };
  resolveBoard(s, { kind: 'board', motions: [motion], expected: [{ 'npb-c01': 'yes' }], options: [], optionYes: [], need: 8 }, ['yes'], null);
  expect(s.offseason.boardHeld).toBe(true);
  expect(JSON.stringify(s.board)).toBe(before);
});

it('keeps both explicit league maps and the 14-club schedule despite a saved single-league vote', () => {
  const s = fixture(); s.year = 2027;
  for (const id of ['new', 'rival']) {
    s.teams.push({ ...structuredClone(s.teams[0]!), id, firstTeamFrom: 2027 });
    s.rosters[id] = { active: [], futures: [], third: [] };
  }
  const sides: Record<string, LeagueSide> = Object.fromEntries(s.teams.map((team) => [team.id, team.id.startsWith('npb-c') || team.id === 'new' ? 'dream' : 'magic']));
  s.leagueSides = { sides };
  s.twelve = { teamId: 'rival', cityId: 'shizuoka', founded: 2026, firstTeam: 2027, format: 'two', gm: 'balanced', manager: 'balanced', leagues: { ...sides }, playoffs: 'npb' };
  const before = JSON.stringify([s.leagueSides, s.twelve, s.board]);
  boardLeagues(s);
  expect(JSON.stringify([s.leagueSides, s.twelve, s.board])).toBe(before);
  const ids = firstTeamIds(s), actualSides = sidesOf(s)!;
  expect(ids).toHaveLength(14);
  const schedule = makeSchedule(ids, s.year, s.seed, undefined, rulesFor(s.year).gamesPerClub, ids.map((id) => actualSides[id] === 'dream' ? 0 : 1));
  expect(schedule).toHaveLength(14 * 143 / 2);
  for (const id of ids) expect(schedule.filter((game) => game.home === id || game.away === id)).toHaveLength(143);
});

it('requires explicit profile support and preserves KBO manual and historical board behavior', () => {
  expect(boardRulesAvailable({})).toBe(true);
  expect(boardRulesAvailable({ league: 'npb' })).toBe(false);
  const remove = registerProfileForTest({ ...profileOf('npb'), board: undefined });
  try { expect(boardRulesAvailable({ league: 'npb' })).toBe(false); } finally { remove(); }
  const s = fixture(); delete s.league; delete s.board; setEra(s);
  expect(boardRulesAvailable(s)).toBe(true);
  expect(checkRule(s, 'firstTeam', 30)).toBeNull();
  setRule(s, 'firstTeam', 30); setEra(s);
  expect((s as LeagueState).board?.changes).toEqual([{ from: 2027, item: 'firstTeam', value: 30, manual: true }]);
  expect(rulesFor(2026).firstTeam.registered).not.toBe(30);
  expect(rulesFor(2027).firstTeam).toEqual({ registered: 30, active: 29 });
  setBoardOn(s, true);
  expect((s as LeagueState).board?.on).toBe(true);
  expect(boardMeets(s, 2026)).toBe(true);
});

it('enables the new Japanese board only on an explicit founding request, without entering the Korean board', () => {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  foundClub(s, { name: 'Board Test', short: 'BT', color: '#6255a4', cityId: NPB_CITIES[0]!.id,
    parentType: 'midsize', parentName: 'Test', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null,
    board: true, profileAssignment: { league: 'central', farmGroup: 'east' } });
  expect(s.teams).toHaveLength(14);
  expect(s.board).toEqual({ on: true, since: 2026, changes: [], log: [] });
  expect(boardMeets(s, 2026)).toBe(false);
});
