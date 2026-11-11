import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { VNode } from 'preact';
import { AGENDA } from '../src/content/board/agenda';
import * as draftroom from '../src/draftroom';
import { setEra, withEra } from '../src/league/era';
import { profileOf, registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { gameRules } from '../src/rules/game';
import { holdProfileBoardMeeting, profileBoardDecision, profileBoardItems, profileCurrentBoardValue, profileMotionText, setProfileBoardOn, setProfileRule } from '../src/league/profile-board-meeting';
import { installProfileBoard, profileBoardState } from '../src/league/profile-board-state';
import { ProfileBoardBody, ProfileBoardOptions } from '../src/ui/ProfileBoard';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';

let restoreMlb: () => void, restoreNpb: () => void;
function render(value: unknown): string {
  if (Array.isArray(value)) return value.map(render).join('');
  if (!value || typeof value !== 'object' || !('props' in value)) return String(value ?? '');
  const node = value as VNode<{ children?: unknown; class?: string }>;
  return `${node.props.class ?? ''} ${render(node.props.children)}`;
}
beforeEach(() => { restoreMlb = registerProfileForTest(MLB_PROFILE); restoreNpb = registerProfileForTest(NPB_PROFILE); });
afterEach(() => { setEra(null); restoreNpb(); restoreMlb(); vi.restoreAllMocks(); });

function fixture(league: 'npb' | 'mlb', year = 2026): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.league = league; s.year = year;
  if (league === 'mlb') { s.teams = MLB_PROFILE.clubs(); s.players = {}; }
  s.rosters = Object.fromEntries(s.teams.map(t => [t.id, { active: [], futures: [], third: [] }]));
  s.user = { teamId: s.teams[0]!.id, firstTeamYear: year } as LeagueState['user'];
  s.offseason = { year, step: 0, draft: null, released: [], done: [] };
  installProfileBoard(s, { on: true, since: year, changes: [], log: [] });
  setEra(s);
  return s;
}

it('does not mutate state or consume randomness while an opted-out board is checked', () => {
  for (const league of ['npb', 'mlb'] as const) {
    const s = fixture(league); delete s.board; setEra(s);
    const before = JSON.stringify(s), random = vi.spyOn(draftroom, 'rng');
    expect(profileBoardDecision(s, 2026)).toBeNull(); holdProfileBoardMeeting(s, 2026);
    expect(random).not.toHaveBeenCalled(); expect(JSON.stringify(s)).toBe(before);
    expect(profileOf(league)).toBe(league === 'npb' ? NPB_PROFILE : MLB_PROFILE);
    random.mockRestore();
  }
});

it('restricts a Japanese-side vote, installs next-season DH and survives JSON replay', () => {
  const run = () => {
    const s = fixture('npb', 2025);
    holdProfileBoardMeeting(s, 2025, [{ item: 'centralDH', now: 0, value: 1, by: null, push: 1 }], ['yes']);
    const board = profileBoardState(s)!, record = board.log[0]!;
    expect(Object.keys(record.votes)).toHaveLength(6); expect(record.need).toBe(5);
    expect(Object.keys(record.votes).every(id => NPB_PROFILE.founding!.baseLeagues[id] === 'central')).toBe(true);
    expect(record.passed).toBe(true); expect(board.changes).toEqual([{ from: 2026, item: 'centralDH', value: 1 }]);
    const game = { homeId: 'npb-c01', awayId: 'npb-p01', homeLeague: 'central', phase: 'regular' as const };
    expect(gameRules({ ...game, year: 2025 }).designatedHitter).toBe(false);
    expect(gameRules({ ...game, year: 2026 }).designatedHitter).toBe(true);
    const saved = JSON.stringify(s); holdProfileBoardMeeting(s, 2025);
    expect(JSON.stringify(s)).toBe(saved);
    const loaded = JSON.parse(saved) as LeagueState; setEra(loaded);
    expect(gameRules({ ...game, year: 2026 }).designatedHitter).toBe(true);
    return saved;
  };
  expect(run()).toBe(run());
});

it('uses only the profile stream and records both association agreement and refusal', () => {
  const outcomes = new Set<boolean>();
  for (let index = 0; index < 25; index++) {
    const s = fixture('mlb'); s.seed = `board-union-${index}`;
    const random = vi.spyOn(draftroom, 'rng');
    holdProfileBoardMeeting(s, 2026, [{ item: 'faSeasons', now: 6, value: 7, by: null, push: 1 }], ['yes']);
    const record = profileBoardState(s)!.log[0]!;
    expect(record.yes).toBeGreaterThanOrEqual(record.need);
    outcomes.add(record.passed);
    expect(profileBoardState(s)!.changes).toHaveLength(record.passed ? 1 : 0);
    if (!record.passed) expect(record.withdrawn).toBe(true);
    expect(random.mock.calls.map(call => call[0])).toEqual([`${s.seed}|mlb:board:2026`]);
    random.mockRestore();
  }
  expect([...outcomes].sort()).toEqual([false, true]);
});

it('rejects an out-of-year CBA motion atomically and keeps deferred motions off the ballot', () => {
  const s = fixture('mlb', 2027); profileBoardState(s)!.since = 2026;
  const before = JSON.stringify(s);
  expect(profileBoardItems(s, 2028, true).some(item => item.cba)).toBe(false);
  expect(() => holdProfileBoardMeeting(s, 2027, [{ item: 'faSeasons', now: 6, value: 5, by: null, push: 1 }])).toThrow();
  expect(JSON.stringify(s)).toBe(before);
  expect(profileBoardItems(s, 2028).some(item => item.id === 'qualifyingOffer')).toBe(false);
});

it('reuses effective rule views and keeps manual FA, active limits and ABS scoped to their season', () => {
  const s = fixture('mlb'); setProfileBoardOn(s, false); setProfileRule(s, 'faSeasons', 5); setProfileRule(s, 'rosterLimit', 27); setProfileRule(s, 'abs', 2);
  const profile = profileOf('mlb'); expect(profileOf('mlb')).toBe(profile);
  expect(profile.majorRoster!.regular.active).toBe(27); expect(profile.umpiring!.absLevel).toBe(2);
  expect(profile.rulesOfYear(2026, false).firstTeam.active).toBe(26);
  expect(profile.rulesOfYear(2027, false).firstTeam.active).toBe(27);
  expect(profile.serviceArbitration!.quote({ publicGrade: 50, age: 28, serviceDays: 5 * 172, onReserve: true }).kind).toBe('freeAgent');
  expect(withEra({ league: 'mlb', year: 2026 }, () => profileOf('mlb'))).toBe(MLB_PROFILE);
  expect(profileOf('mlb').majorRoster!.regular.active).toBe(27);
  const item = AGENDA.mlb.find(item => item.id === 'faSeasons')!;
  expect(profileCurrentBoardValue(s, item, 2026)).toBe(6);
});

it('does not let a club propose a rule for the other league', () => {
  const s = fixture('npb', 2025);
  s.user!.teamId = 'npb-p01';
  expect(profileBoardDecision(s, 2025)!.options.some(m => m.item === 'centralDH')).toBe(false);
  const before = JSON.stringify(s);
  expect(() => holdProfileBoardMeeting(s, 2025, [{ item: 'centralDH', now: 0, value: 1, by: s.user!.teamId, push: 0 }])).toThrow();
  expect(JSON.stringify(s)).toBe(before);
});

it('renders the shared vote and settings controls without exposing internal league identifiers', () => {
  const s = fixture('npb', 2025), d = profileBoardDecision(s, 2025)!;
  const html = render(ProfileBoardBody({ league: s, decision: d, choices: {}, choose: () => undefined }));
  expect(html).toContain('board-motion'); expect(html).not.toContain('centralDH');
  setProfileBoardOn(s, false);
  const settings = render(ProfileBoardOptions({ league: s, busy: false, onAct: () => undefined }));
  expect(settings).toContain('rule-editor'); expect(settings).not.toContain('reverseNomination');
  expect(settings).not.toContain('{league}');
  expect(profileMotionText('npb', { item: 'centralDH', now: 0, value: 1 })).not.toContain('{league}');
});

it('keeps a decided motion off the next winter ballot while manual settings stay available', () => {
  const s = fixture('npb', 2025);
  holdProfileBoardMeeting(s, 2025, [{ item: 'centralDH', now: 0, value: 1, by: null, push: 1 }], ['yes']);
  expect(profileBoardItems(s, 2026, true).some(item => item.id === 'centralDH')).toBe(false);
  expect(profileBoardItems(s, 2027, true).some(item => item.id === 'centralDH')).toBe(false);
  expect(profileBoardItems(s, 2028, true).some(item => item.id === 'centralDH')).toBe(true);
  expect(profileBoardItems(s, 2027).some(item => item.id === 'centralDH')).toBe(true);
});

it('allows restoring accepted Japanese profile defaults outside the generic agenda range', () => {
  const s = fixture('npb'); setProfileBoardOn(s, false);
  for (const [id, changed, initial] of [['postingSeasons', 6, 0], ['developmentRoster', 30, 10]] as const) {
    const item = profileBoardItems(s, 2027).find(item => item.id === id)!;
    expect(item.values).toContain(initial);
    setProfileRule(s, id, changed); setProfileRule(s, id, initial);
    expect(profileCurrentBoardValue(s, item, 2027)).toBe(initial);
  }
  expect(profileOf('npb').rules.posting!.seasons).toBe(0);
  expect(profileOf('npb').draftPolicy).toHaveProperty('development.organizationTarget', 10);
});

it('does not propose abolishing FA as a shorter-service player benefit', () => {
  const s = fixture('npb');
  profileBoardState(s)!.changes = [{ from: 2026, item: 'faDomestic', value: 7 }, { from: 2026, item: 'faOverseas', value: 8 }];
  setEra(s);
  expect(profileBoardDecision(s, 2026)!.motions.some(m => ['faDomestic', 'faOverseas'].includes(m.item) && m.value === 0)).toBe(false);
  const refused = new Set<boolean>();
  for (let index = 0; index < 20; index++) {
    const trial = fixture('npb'); trial.seed = `abolition-${index}`;
    holdProfileBoardMeeting(trial, 2026, [{ item: 'faDomestic', now: 8, value: 7, by: null, push: 1 }], ['yes']);
    const board = profileBoardState(trial)!;
    board.log = []; board.changes = [{ from: 2026, item: 'faDomestic', value: 7 }]; trial.offseason!.boardHeld = false;
    setEra(trial);
    holdProfileBoardMeeting(trial, 2026, [{ item: 'faDomestic', now: 7, value: 0, by: null, push: 1 }], ['yes']);
    refused.add(!!board.log[0]!.withdrawn);
  }
  expect(refused.has(true)).toBe(true);
});

it('allows dissent and defeats for ordinary committee proposals across deterministic seeds', () => {
  const outcomes = new Set<boolean>();
  for (let index = 0; index < 40; index++) {
    const s = fixture('npb'); s.seed = `committee-${index}`;
    const d = profileBoardDecision(s, 2026)!;
    holdProfileBoardMeeting(s, 2026, d.motions, d.motions.map(() => 'yes'));
    for (const row of profileBoardState(s)!.log) outcomes.add(row.passed);
  }
  expect([...outcomes].sort()).toEqual([false, true]);
});
