import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { apply } from '../src/league/actions';
import { beginProfileGameDay } from '../src/league/profile-game-calendar';
import { runProfileCalendarEvents } from '../src/league/profile-calendar-events';
import { submitDraftPick } from '../src/league/offseason';
import { playDay } from '../src/league/season';
import type { LeagueState } from '../src/league/state';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });
function fixture(): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.players = Object.fromEntries(Object.values(s.players).map((player) => { player.id = `veteran-${player.id}`; return [player.id, player]; }));
  for (const roster of Object.values(s.rosters)) for (const key of ['active', 'futures', 'third'] as const) roster[key] = roster[key].map((id) => `veteran-${id}`);
  s.seed = 'calendar-draft-interruption'; s.phase = 'regular';
  s.profileCalendar = { year: 2026, date: '2026-10-20', closedThrough: '2026-10-20', completed: [] };
  s.schedule = [{ id: 'late-season', date: '2026-10-23', home: s.teams[0]!.id, away: s.teams[6]!.id }];
  s.user = { teamId: s.teams[0]!.id } as LeagueState['user'];
  return s;
}
function finishDraft(s: LeagueState) {
  for (let guard = 0; guard < 40 && s.pending; guard++) {
    const pending = s.pending;
    if (pending.kind !== 'draftPick') throw new Error('Unexpected non-draft decision');
    const draft = s.profileCalendar!.draft!;
    submitDraftPick(s, draft, pending.canPass ? null : s.players[pending.eligible![0]!]!, !!pending.canPass);
    s.pending = null;
    runProfileCalendarEvents(s, s.profileCalendar!.date);
  }
  expect(s.pending).toBeNull(); expect(s.profileCalendar!.completed).toContain('draft:2026');
}

it('interrupts an idle date on October22 and preserves exactly one resumable draft across save/reload', () => {
  const s = fixture(), idle: string[] = [];
  expect(beginProfileGameDay(s, '2026-10-21', (date) => idle.push(date))).toBe(true);
  expect(s.profileCalendar!.draft).toBeUndefined();
  expect(beginProfileGameDay(s, '2026-10-24', (date) => idle.push(date))).toBe(false);
  expect(idle).toEqual(['2026-10-21']);
  expect(s.profileCalendar).toMatchObject({ date: '2026-10-22', closedThrough: '2026-10-21' });
  expect(s.pending).toMatchObject({ kind: 'draftPick', nomination: { attempt: 0 } });
  const restored = JSON.parse(JSON.stringify(s)) as LeagueState;
  finishDraft(s); finishDraft(restored);
  expect(restored.profileCalendar!.draft).toEqual(s.profileCalendar!.draft);
  expect(restored.profileDraftRights).toEqual(s.profileDraftRights);
  const picks = s.draftLog!.length;
  expect(beginProfileGameDay(s, '2026-10-24', (date) => idle.push(date))).toBe(true);
  expect(idle).toEqual(['2026-10-21', '2026-10-22', '2026-10-23']);
  expect(s.draftLog).toHaveLength(picks);
  for (const right of Object.values(s.profileDraftRights!)) {
    expect(right.selectedOn).toBe('2026-10-22'); expect(right.state).toBe('held');
    expect(s.players[right.id]!.contract).toBeNull(); expect(s.players[right.id]!.teamId).toBeNull();
  }
});

it('pauses the regular game loop before a delayed game and resumes it only after the draft', () => {
  const s = fixture();
  expect(playDay(s)).toBe(false);
  expect(s.next).toBe(0); expect(s.scores).toEqual([]);
  expect(s.profileCalendar!.date).toBe('2026-10-22');
  finishDraft(s);
  // Administrative fixture has no complete lineups, so only the queued date is advanced here.
  s.user = null;
  playDay(s);
  expect(s.next).toBe(1); expect(s.profileCalendar!.closedThrough).toBe('2026-10-23');
});

it('keeps nextSeason from closing an unfinished postseason when its next date pauses for the draft', () => {
  const s = fixture(); s.phase = 'postseason';
  s.bracket = { year: 2026, mode: 'one', stage: 3, seeds: [s.teams[0]!.id, s.teams[6]!.id], done: false,
    live: [{ round: 'ks', high: s.teams[0]!.id, low: s.teams[6]!.id, need: 4, homes: [true, true, false, false, false, true, true], date: '2026-10-23', i: 0, hw: 0, lw: 0, games: [] }] };
  apply(s, { kind: 'nextSeason' });
  expect(s.pending?.kind).toBe('draftPick'); expect(s.phase).toBe('postseason');
  expect(s.offseason).toBeNull(); expect(s.history).toEqual([]); expect(s.bracket.live[0]!.i).toBe(0);
  expect(s.profileCalendar!.date).toBe('2026-10-22');
});

it('does not create a calendar draft in the legacy profile', () => {
  const s = fixture(), before = JSON.stringify(s); setEra(null);
  expect(runProfileCalendarEvents(s, '2026-10-22')).toBe(true);
  expect(JSON.stringify(s)).toBe(before);
});
