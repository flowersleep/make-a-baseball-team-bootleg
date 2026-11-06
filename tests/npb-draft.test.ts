import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { NPB_DRAFT } from '../src/rules/profiles/npb-draft';
import { registerProfileForTest } from '../src/rules/profile';
import { openDraft, runDraft, makePick, submitDraftPick, draftPathOf } from '../src/league/offseason';
import { profileDraftSlots, profileDraftEligible, submitProfileNomination, resolveProfileNominations, runProfileRegular, runProfileDevelopment, passProfilePick } from '../src/league/profile-draft';
import type { LeagueState } from '../src/league/state';
import { makeSave, serializeSave, parseSave } from '../src/save/format';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });

function state(): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.seed = 'profile-draft-test'; s.players = {};
  for (const teamId of Object.keys(s.rosters)) s.rosters[teamId] = { active: [], futures: [], third: [] };
  return s;
}

it('replaces expansion first-round slots without additional or every-round priority picks', () => {
  const s = state();
  s.leagueSides = { sides: { expansion: 'dream', rival: 'magic' } };
  const existing = s.teams.map((t) => t.id);
  const slots = profileDraftSlots(s, 2026, existing, ['expansion', 'rival']);
  expect(slots).toHaveLength(140);
  expect(slots.slice(0, 2)).toEqual([{ teamId: 'expansion', label: '1R', round: 1, priority: true }, { teamId: 'rival', label: '1R', round: 1, priority: true }]);
  expect(slots.filter((slot) => slot.priority)).toHaveLength(2);
  for (const id of [...existing, 'expansion', 'rival']) expect(slots.filter((slot) => slot.teamId === id)).toHaveLength(10);
  const second = slots.filter((slot) => slot.round === 2).map((slot) => slot.teamId);
  const third = slots.filter((slot) => slot.round === 3).map((slot) => slot.teamId);
  expect(second.slice(0, 4)).toEqual(['rival', 'expansion', 'npb-p01', 'npb-c01']);
  expect(third).toEqual([...second].reverse());
  expect(() => profileDraftSlots(s, 2026, [...existing, 'unknown'])).toThrow(/assignments/);
});

it('persists simultaneous collisions, resolves one winner per nominee, and only retries losing clubs', () => {
  const s = state();
  const clubs = s.teams.slice(0, 3).map((t) => t.id);
  const d = openDraft(s, 2026, profileDraftSlots(s, 2026, clubs));
  const [a, b, c] = d.pool;
  for (const club of clubs) submitProfileNomination(s, d, club, a!);
  expect(() => submitProfileNomination(s, d, clubs[0]!, b!)).toThrow();
  expect(d.pool).toContain(a); expect(s.players[a!]!.teamId).toBeNull();
  s.offseason = { year: 2026, step: 0, draft: d, released: [], done: [] };
  const packed = serializeSave(makeSave(s.seed, [], { at: { year: 2026, phase: 'founding' }, state: s }, new Date('2026-11-06T00:00:00Z')));
  const restored = parseSave(packed).snapshot!.state as LeagueState;
  expect(resolveProfileNominations(s, d)).toBe(true);
  expect(resolveProfileNominations(restored, restored.offseason!.draft!)).toBe(true);
  expect(restored.offseason!.draft!.profile).toEqual(d.profile);
  expect(Object.keys(d.profile!.first.awarded)).toHaveLength(1);
  expect(profileDraftEligible(s, d)).not.toContain(a);
  expect(resolveProfileNominations(s, d)).toBe(false);
  for (const club of clubs.filter((id) => !d.profile!.first.awarded[id])) submitProfileNomination(s, d, club, b!);
  resolveProfileNominations(s, d);
  const last = clubs.find((id) => !d.profile!.first.awarded[id])!;
  submitProfileNomination(s, d, last, c!); resolveProfileNominations(s, d);
  expect(new Set(Object.values(d.profile!.first.awarded)).size).toBe(3);
  expect(d.profile!.first.draws.map((row) => row.clubs.length)).toEqual([3, 2, 1]);
});

it('uses the existing draftPick decision for user nominations and explicit legal passes', () => {
  const s = state(), clubs = s.teams.slice(0, 3).map((t) => t.id);
  s.user = { teamId: clubs[0]! } as LeagueState['user'];
  const d = openDraft(s, 2026, profileDraftSlots(s, 2026, clubs));
  const handlers = { choose: (_team: string, ids: string[]) => s.players[ids[0]!] ?? null, commit: (p: (typeof s.players)[string]) => makePick(s, d, p) };
  expect(runProfileRegular(s, d, handlers)).toBe('wait');
  expect(s.pending).toMatchObject({ kind: 'draftPick', nomination: { attempt: 0 }, canPass: false });
  expect(Object.keys(d.profile!.first.nominations)).toHaveLength(2);
  expect(() => passProfilePick(d)).toThrow();
  submitDraftPick(s, d, s.players[d.pool[0]!]!);
  for (let steps = 0; steps < 10 && d.profile!.phase === 'first'; steps++) {
    s.pending = null;
    runProfileRegular(s, d, handlers);
    const pending = s.pending as LeagueState['pending'];
    if (pending?.kind === 'draftPick' && pending.nomination) submitDraftPick(s, d, s.players[pending.eligible![0]!]!);
  }
  expect(d.profile!.phase).toBe('regular');
  expect(s.pending).toMatchObject({ kind: 'draftPick', canPass: true });
  const before = d.next; submitDraftPick(s, d, null, true);
  expect(d.next).toBe(before + 1); expect(d.profile!.passed).toContain(clubs[0]);
});

it('completes the common 12-club draft with 120 regular selections and a separate development draft', () => {
  const s = state(), d = openDraft(s, 2026, profileDraftSlots(s, 2026, s.teams.map((t) => t.id)));
  expect(runDraft(s, d)).toBe('done');
  const players = Object.values(s.players);
  const regular = Object.values(s.profileDraftRights!).filter((right) => right.kind === 'registered').map((right) => s.players[right.id]!);
  expect(d.profile).toMatchObject({ phase: 'done', counted: regular.filter((p) => !p.origin.draftTotalCategory).length });
  expect(Object.values(s.profileDraftRights!).filter((right) => right.kind === 'registered')).toHaveLength(120);
  expect(players.every((p) => p.contract === null && p.teamId === null)).toBe(true);
  expect(Object.values(s.profileDraftRights!).filter((right) => right.kind === 'development')).toHaveLength(60);
  expect(Object.values(s.profileDraftRights!).filter((right) => right.kind === 'development').every((right) => right.bonus === 300)).toBe(true);
  expect(d.pool).toEqual([]);
  const college = players.find((p) => p.origin.entryCategory === 'college');
  if (college) expect(draftPathOf(college)).toBe('college');
});

it('keeps the 120 counted maximum for fourteen clubs and permits extended rounds after a pass', () => {
  const s = state();
  for (const [id, side] of [['expansion', 'dream'], ['rival', 'magic']] as const) {
    s.teams.push({ ...s.teams[0]!, id }); s.rosters[id] = { active: [], futures: [], third: [] };
    (s.leagueSides ??= { sides: {} }).sides[id] = side;
  }
  const d = openDraft(s, 2026, profileDraftSlots(s, 2026, s.teams.map((t) => t.id), ['expansion', 'rival']));
  for (const id of d.pool) delete s.players[id]!.origin.draftTotalCategory;
  runDraft(s, d);
  expect(d.profile!.counted).toBe(120);
  expect(Object.values(s.profileDraftRights ?? {}).filter((right) => right.kind === 'registered')).toHaveLength(120);
  expect(Object.values(s.profileDraftRights ?? {}).filter((right) => right.kind === 'development')).toHaveLength(0);
  expect(d.profile!.developmentOpened).toBe(false);
  expect(d.slots.some((slot) => slot.development)).toBe(false);
  const restore = registerProfileForTest({ ...NPB_PROFILE, draftPolicy: { ...NPB_DRAFT, normalRounds: 2, countedMaximum: 10, development: { ...NPB_DRAFT.development, rounds: 0 } } });
  try {
    const small = state(), clubs = small.teams.slice(0, 3).map((t) => t.id);
    const draft = openDraft(small, 2026, profileDraftSlots(small, 2026, clubs));
    draft.next = 3; draft.profile!.phase = 'regular'; draft.profile!.counted = 3; draft.profile!.passed = [clubs[0]!];
    runDraft(small, draft);
    expect(draft.profile!.counted).toBe(10);
    expect(Math.max(...draft.slots.map((slot) => slot.round ?? 0))).toBeGreaterThan(2);
  } finally { restore(); }
});

it.each([119, 120, 121])('opens the development meeting only below the counted maximum (%i)', (counted) => {
  const s = state(), club = s.teams[0]!.id;
  const d = openDraft(s, 2026, profileDraftSlots(s, 2026, [club]));
  d.slots = []; d.next = 0; d.profile!.phase = 'development'; d.profile!.counted = counted;
  const poolBefore = [...d.pool];
  const choose = vi.fn((_team: string, ids: string[]) => s.players[ids[0]!] ?? null);
  expect(runProfileDevelopment(s, d, { choose, commit: (p) => makePick(s, d, p) })).toBe('done');
  expect(d).toMatchObject({ developmentDone: true, userDevelopmentDone: true, profile: { phase: 'done' } });
  expect(s.pending).toBeNull();
  if (counted < NPB_DRAFT.countedMaximum) {
    expect(d.profile!.developmentOpened).toBe(true);
    expect(choose).toHaveBeenCalledTimes(NPB_DRAFT.development.rounds);
    expect(d.slots).toHaveLength(NPB_DRAFT.development.rounds);
    expect(d.pool).toHaveLength(poolBefore.length - NPB_DRAFT.development.rounds);
  } else {
    expect(d.profile!.developmentOpened).toBe(false);
    expect(choose).not.toHaveBeenCalled();
    expect(d.slots).toEqual([]);
    expect(d.pool).toEqual(poolBefore);
    expect(Object.values(s.players).every((p) => p.contract === null)).toBe(true);
  }
});

it('excludes designated sources from the count but ends all regular selections at the maximum', () => {
  const s = state(), d = openDraft(s, 2026, profileDraftSlots(s, 2026, s.teams.map((t) => t.id)));
  for (const id of d.pool) delete s.players[id]!.origin.draftTotalCategory;
  const exempt = s.players[d.pool[0]!]!;
  exempt.origin.draftTotalCategory = 'domestic-independent';
  const anotherExempt = s.players[d.pool[1]!]!;
  anotherExempt.origin.draftTotalCategory = 'foreign-professional';
  const ordinary = s.players[d.pool[2]!]!;
  d.profile!.counted = 119; d.profile!.phase = 'regular';
  expect(profileDraftEligible(s, d)).toContain(exempt.id);
  makePick(s, d, exempt);
  expect(d.profile!.counted).toBe(119);
  makePick(s, d, ordinary);
  expect(d.profile!.counted).toBe(120);
  expect(d.pool).toContain(anotherExempt.id);
  expect(profileDraftEligible(s, d)).toEqual([]);
  const choose = vi.fn(() => anotherExempt), commit = vi.fn();
  expect(runProfileRegular(s, d, { choose, commit })).toBe('done');
  expect(choose).not.toHaveBeenCalled(); expect(commit).not.toHaveBeenCalled();
  expect(anotherExempt.contract).toBeNull();
});

it('allows an explicit pass in an open development round', () => {
  const s = state(), d = openDraft(s, 2026, profileDraftSlots(s, 2026, s.teams.map((t) => t.id)));
  d.profile!.counted = 119;
  d.profile!.phase = 'development'; d.slots = [{ teamId: s.teams[0]!.id, label: 'D1R', round: 1, development: true }];
  d.next = 0; passProfilePick(d);
  expect(d.profile!.developmentPassed).toEqual([s.teams[0]!.id]);
});
