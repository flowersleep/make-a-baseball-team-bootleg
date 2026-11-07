import { afterEach, beforeEach, expect, it } from 'vitest';
import { mlbDraftOrder } from '../src/rules/profiles/mlb-draft';
import { mlbPlanPolicy } from '../src/rules/profiles/mlb-draft-policy';
import { assembleMlbDraftEntitlements } from '../src/rules/profiles/mlb-draft-entitlements';
import { evaluateFinalMlbDraftPool } from '../src/rules/profiles/mlb-draft-pool';
import { emptyMlbDraftLedger, registerMlbLedgerPlan, assertMlbLedger } from '../src/league/profile-mlb-draft-ledger';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { installProfileBoard, profileBoardState } from '../src/league/profile-board-state';
import { mlbProfileDraftSlots, prepareMlbDraftPlan } from '../src/league/profile-mlb-draft';
import { snapshotProfileBoardProspects, noteProfileBoardOpeningRoster, closeProfileBoardProspects, earnedProfilePpi } from '../src/league/profile-board-prospects';
import { emptyBat, emptyPit, type LeagueState } from '../src/league/state';
import { isPitcher } from '../src/league/players';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';

let restore: () => void;
beforeEach(() => { restore = registerProfileForTest(MLB_PROFILE); });
afterEach(() => { setEra(null); restore(); });
const clubs = Array.from({ length: 30 }, (_, n) => `club-${n}`);
const request = { seed: 'board-plan', baseOrder: clubs, nonPlayoffOrder: clubs.slice(0, 18) };

it.each([{ rounds: 5, lotteryPicks: 0 }, { rounds: 40, lotteryPicks: 10 }])('uses the saved voted policy through entitlement, calendar and pool validation: %j', policy => {
  const ordinary = mlbDraftOrder({ ...request, policy });
  expect(ordinary.picks).toHaveLength(30 * policy.rounds);
  expect(ordinary.lottery.winners).toHaveLength(policy.lotteryPicks);
  const input = { year: 2027, policy, basePicks: ordinary.picks, baseOrder: clubs, lottery: ordinary.lottery,
    boardPicks: [{ kind: 'cb-a' as const, teamId: clubs[0]!, sourceId: clubs[0]! },
      { kind: 'cb-b' as const, teamId: clubs[1]!, sourceId: clubs[1]! },
      { kind: 'ppi' as const, teamId: clubs[2]!, sourceId: 'prospect' }], compensations: [], forfeitures: [] };
  const rights = assembleMlbDraftEntitlements(input);
  expect(rights.picks).toHaveLength(30 * policy.rounds + 3);
  expect(rights.picks.slice(30, 32).map(p => p.selectionKind)).toEqual(['ppi', 'cb-a']);
  expect(rights.picks[62]!.selectionKind).toBe('cb-b');
  expect(() => assembleMlbDraftEntitlements({ ...input, boardPicks: [...input.boardPicks,
    { kind: 'cb-b', teamId: clubs[0]!, sourceId: clubs[0]! }] })).toThrow('CB award');
  expect(() => assembleMlbDraftEntitlements({ ...input, boardPicks: [...input.boardPicks,
    { kind: 'ppi', teamId: clubs[2]!, sourceId: 'another-prospect' }] })).toThrow('PPI award');
  const book = registerMlbLedgerPlan(emptyMlbDraftLedger(), { ...input, basis: 'live', policyVersion: 'mlb-section-6-v1', registeredOn: '2027-07-11', priorYearBasis: 'history-only' });
  expect(() => assertMlbLedger(JSON.parse(JSON.stringify(book)))).not.toThrow();
  const picks = rights.picks.filter(p => p.teamId === clubs[0]);
  const pool = evaluateFinalMlbDraftPool({ rounds: policy.rounds,
    assignedPicks: picks.map(p => ({ pickId: p.pickId, overall: p.overall, round: p.round, slotUSD: Math.round(p.slot * 1000) })),
    results: picks.map(p => ({ pickId: p.pickId, status: 'signed' as const, actualBonusUSD: p.round <= 10 ? Math.round(p.slot * 1000) : 150_000 })) });
  expect(pool.excessUSD).toBe(0); expect(pool.nextDraftOrdinaryFirstRoundForfeitures).toBe(0);
  expect(pool.assignedPoolUSD).toBe(picks.reduce((n, p) => n + Math.round(p.slot * 1000), 0));
});

it('retains the exact ordinary draft without a voted policy and rejects malformed changes', () => {
  expect(mlbDraftOrder(request)).toEqual(mlbDraftOrder({ ...request, policy: { rounds: 20, lotteryPicks: 6 } }));
  expect(() => mlbPlanPolicy({ rounds: 21, lotteryPicks: 6 })).toThrow();
  expect(() => mlbPlanPolicy({ rounds: 20, lotteryPicks: 2 })).toThrow();
});

function state(): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.league = 'mlb'; s.leagueVersion = MLB_PROFILE.version; s.teams = MLB_PROFILE.clubs(); s.year = 2027;
  s.rosters = Object.fromEntries(s.teams.map(t => [t.id, { active: [], futures: [], third: [] }]));
  s.profileCalendar = { year: 2027, date: '2027-02-01', completed: [] };
  s.phase = 'regular'; s.offseason = null;
  const table = s.teams.map((t, index) => ({ teamId: t.id, rank: index + 1, w: 90 - index, l: 72 + index, t: 0, pct: (90 - index) / 162, gb: index, rs: 700, ra: 700, streak: '' }));
  s.history = [{ year: 2026, table, champion: table[0]!.teamId,
    series: Array.from({ length: 6 }, (_, n) => ({ round: 'ks' as const, high: table[n * 2]!.teamId, low: table[n * 2 + 1]!.teamId,
      winner: table[n * 2]!.teamId, highWins: 4, lowWins: 0, games: [] })),
    totals: { bat: emptyBat(), pit: emptyPit(), games: 2430 } }];
  installProfileBoard(s, { on: true, since: 2026, changes: [], log: [] });
  setEra(s);
  return s;
}

it('saves CB and PPI once in the real draft plan and retains their order after a reload or a later rule change', () => {
  const s = state(); s.players = {};
  profileBoardState(s)!.changes = [{ from: 2027, item: 'cbRounds', value: 1 }, { from: 2026, item: 'ppi', value: 1 }];
  s.profileBoardProspects = { 2026: { publishedOn: '2026-02-01', rows: [], awards: [{ playerId: 'winner', clubId: s.teams[0]!.id,
    prospectRank: 1, onOpeningRoster: true, fullService: true, rookieOfYearRank: 1, mvpRank: null, cyYoungRank: null }] } };
  setEra(s);
  const plan = prepareMlbDraftPlan(s, 2027), saved = JSON.stringify(plan), slots = mlbProfileDraftSlots(s, 2027);
  expect(plan.boardPicks!.some(p => p.kind === 'ppi')).toBe(true);
  expect(plan.boardPicks!.filter(p => p.kind.startsWith('cb')).length).toBeGreaterThanOrEqual(10);
  expect(slots).toHaveLength(600 + plan.boardPicks!.length);
  expect(slots.some(slot => slot.label.includes('CB-A'))).toBe(true);
  expect(slots.some(slot => slot.label.includes('PPI'))).toBe(true);
  const copy = JSON.parse(JSON.stringify(s)) as LeagueState;
  profileBoardState(copy)!.changes.push({ from: 2027, item: 'cbRounds', value: 0 }, { from: 2027, item: 'draftRounds', value: 5 });
  setEra(copy);
  expect(JSON.stringify(prepareMlbDraftPlan(copy, 2027))).toBe(saved);
  expect(mlbProfileDraftSlots(copy, 2027)).toEqual(slots);
});

it('freezes public preseason prospects, observes the first roster only and awards PPI from an actual recorded full season', () => {
  const s = state(), team = s.teams[0]!.id;
  const p = Object.values(s.players).find(p => !isPitcher(p))!;
  s.players = { [p.id]: p }; p.teamId = team; p.career = []; p.service.creditedSeasons = 0; p.service.carriedDays = 0;
  delete p.service.majorContractService;
  s.rosters[team]!.active = [p.id];
  profileBoardState(s)!.changes = [{ from: 2027, item: 'ppi', value: 1 }];
  snapshotProfileBoardProspects(s);
  expect(s.profileBoardProspects![2027]!.rows).toHaveLength(1);
  noteProfileBoardOpeningRoster(s, team, '2027-03-26');
  s.rosters[team]!.active = []; noteProfileBoardOpeningRoster(s, team, '2027-04-01');
  expect(s.profileBoardProspects![2027]!.rows[0]).toMatchObject({ onOpeningRoster: true, openingOn: '2027-03-26', rank: 1 });
  const bat = { ...emptyBat(), pa: 650, ab: 580, h: 180, hr: 40, r: 110, rbi: 120, bb: 70, g: 162 };
  p.career.push({ year: 2027, teamId: team, age: 22, days: 172, registeredDays: 172, bat, pit: null, war: 10 });
  p.service.creditedSeasons = 1;
  s.history.push({ ...s.history[0]!, year: 2027, totals: { ...s.history[0]!.totals, bat }, series: [], champion: team });
  closeProfileBoardProspects(s);
  expect(earnedProfilePpi(s, 2028)).toEqual([{ clubId: team, playerId: p.id }]);
  s.profileBoardProspects![2027]!.awards!.push({ ...s.profileBoardProspects![2027]!.awards![0]!, playerId: 'second-winner' });
  expect(earnedProfilePpi(s, 2028)).toEqual([{ clubId: team, playerId: p.id }]);
  const saved = JSON.stringify(s.profileBoardProspects);
  snapshotProfileBoardProspects(s); closeProfileBoardProspects(s);
  expect(JSON.stringify(s.profileBoardProspects)).toBe(saved);
  const off = state(); delete off.board; const before = JSON.stringify(off);
  snapshotProfileBoardProspects(off);
  expect(JSON.stringify(off)).toBe(before);
});
