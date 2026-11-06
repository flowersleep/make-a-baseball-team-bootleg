import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { registeredIds, type LeagueState } from '../src/league/state';
import { activeDraftCandidates, checkSecondPick, checkSecondSubmission, isSecondDraftYear, makeSecondPick, openSecondDraft, recommendedSecondSubmission, runSecondDraft, secondPool, submitSecondCandidates } from '../src/league/seconddraft';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { vi.unstubAllEnvs(); setEra(null); });
const state = () => {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  for (const p of Object.values(s.players)) p.proSince = 2025;
  s.profileCalendar = { year: 2026, date: '2026-12-09', completed: [] };
  return s;
};

it('uses submitted candidates, annual participation, one mandatory exchange each, and unchanged salaries', () => {
  const s = state();
  expect(isSecondDraftYear(2026)).toBe(true); expect(isSecondDraftYear(2027)).toBe(true);
  const before = new Map(Object.values(s.players).map((p) => [p.id, JSON.stringify(p.contract?.salaries)]));
  const d = openSecondDraft(s, 2026);
  expect(Object.values(d.active!.submitted).every((ids) => ids.length === 2)).toBe(true);
  expect(d.protected).toEqual({});
  expect(runSecondDraft(s, d)).toBe('done');
  expect(new Set(d.active!.selected).size).toBe(12);
  expect(Object.values(d.losses).every((n) => n >= 1 && n <= 2)).toBe(true);
  expect(d.active!.priority).toHaveLength(12);
  for (const p of Object.values(s.players)) expect(JSON.stringify(p.contract?.salaries)).toBe(before.get(p.id));
  expect(s.transactions?.every((tx) => tx.date === '2026-12-09')).toBe(true);
  expect(Object.values(s.players).flatMap((p) => p.moves ?? []).filter((row) => row.kind === 'secondDraft').every((row) => row.date === '2026-12-09')).toBe(true);
});

it('excludes next-season rookie contracts while retaining current-season rookies in the existing candidate pool', () => {
  const s = state(), teamId = s.teams[0]!.id;
  const p = s.players[s.rosters[teamId]!.active[0]!]!;
  p.proSince = 2027;
  expect(activeDraftCandidates(s, teamId, 2026).map((row) => row.id)).not.toContain(p.id);
  p.proSince = 2026;
  expect(activeDraftCandidates(s, teamId, 2026).map((row) => row.id)).toContain(p.id);
});

it('stores mandatory selections until a complete exchange, keeping every paused roster at or below 70', () => {
  const s = state();
  for (const team of s.teams) {
    const sample = s.players[s.rosters[team.id]!.active[0]!]!;
    while (registeredIds(s, team.id).length < 70) {
      const p = structuredClone(sample); p.id = `${team.id}-fill-${registeredIds(s, team.id).length}`;
      s.players[p.id] = p; s.rosters[team.id]!.futures.push(p.id);
    }
  }
  const teamId = s.teams[0]!.id;
  s.user = { teamId, firstTeamYear: 2026 } as LeagueState['user'];
  const d = openSecondDraft(s, 2026);
  submitSecondCandidates(s, d, teamId, recommendedSecondSubmission(s, d, teamId));
  expect(runSecondDraft(s, d)).toBe('wait');
  const saved = JSON.parse(JSON.stringify({ s, d })) as { s: LeagueState; d: typeof d };
  const finish = (game: LeagueState, draft: typeof d) => {
    for (let guard = 0; guard < 8; guard++) {
      for (const team of game.teams) expect(registeredIds(game, team.id)).toHaveLength(70);
      const round = draft.slots[draft.next]!.round;
      const pool = secondPool(game, draft, teamId);
      if (round === 2) expect(pool).toHaveLength(0);
      makeSecondPick(game, draft, round === 1 ? pool[0]!.id : null);
      if (runSecondDraft(game, draft) === 'done') return;
    }
    throw new Error('Active draft did not finish');
  };
  finish(s, d); finish(saved.s, saved.d);
  expect(saved).toEqual({ s, d });
  for (const team of s.teams) expect(registeredIds(s, team.id)).toHaveLength(70);
  expect(d.active!.pendingTransfers).toBeUndefined();
  expect(d.picked).toHaveLength(12);
});

it('validates submitted identity, duplicate, salary exception, and frozen-list boundaries without mutation', () => {
  const s = state(), teamId = s.teams[0]!.id;
  s.user = { teamId, firstTeamYear: 2026 } as LeagueState['user'];
  const d = openSecondDraft(s, 2026), ids = recommendedSecondSubmission(s, d, teamId);
  expect(checkSecondSubmission(s, d, teamId, ['unknown'])).toBeTruthy();
  expect(checkSecondSubmission(s, d, teamId, [ids[0]!, ids[0]!])).toBeTruthy();
  const p = s.players[ids[1]!]!; p.contract!.salaries[0]!.amount = 6_000;
  expect(checkSecondSubmission(s, d, teamId, ids)).toBeTruthy();
  p.contract!.salaries[0]!.amount = 420;
  submitSecondCandidates(s, d, teamId, ids);
  const saved = JSON.stringify(d);
  expect(() => submitSecondCandidates(s, d, teamId, ids)).toThrow();
  expect(JSON.stringify(d)).toBe(saved);
  const third = s.rosters[teamId]!.third[0]!;
  expect(activeDraftCandidates(s, teamId, 2026).map((p) => p.id)).not.toContain(third);
});

it('resumes submitted-list picks deterministically and never allows a mandatory pass or unsubmitted player', () => {
  const s = state(), teamId = s.teams[0]!.id;
  s.user = { teamId, firstTeamYear: 2026 } as LeagueState['user'];
  const d = openSecondDraft(s, 2026);
  expect(runSecondDraft(s, d)).toBe('wait');
  expect(s.pending).toMatchObject({ kind: 'secondSubmit', minimum: 2, maximum: 3 });
  submitSecondCandidates(s, d, teamId, recommendedSecondSubmission(s, d, teamId));
  expect(runSecondDraft(s, d)).toBe('wait');
  expect(s.pending).toMatchObject({ kind: 'secondPick', mustPick: true });
  expect(checkSecondPick(s, d, null)).toBeTruthy();
  expect(() => makeSecondPick(s, d, null)).toThrow();
  const neverSubmitted = Object.values(s.players).find((p) => p.contract?.kind === 'development')!.id;
  expect(checkSecondPick(s, d, neverSubmitted)).toBeTruthy();
  const clone = JSON.parse(JSON.stringify({ s, d })) as { s: LeagueState; d: typeof d };
  const finish = (game: LeagueState, draft: typeof d) => {
    for (let guard = 0; guard < 10; guard++) {
      const pick = secondPool(game, draft, teamId)[0];
      makeSecondPick(game, draft, draft.slots[draft.next]?.round === 1 ? pick!.id : null);
      if (runSecondDraft(game, draft) === 'done') return;
    }
    throw new Error('Active draft did not terminate');
  };
  finish(s, d); finish(clone.s, clone.d);
  expect(clone.d).toEqual(d); expect(clone.s).toEqual(s);
});
