import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { beginProfileGameDay, finishProfileGameDay } from '../src/league/profile-game-calendar';
import { beginProfileSeasonDay, finishProfileSeasonDay, playDay } from '../src/league/season';
import { postseasonDay } from '../src/league/postseason';
import { claimProfileWaiver, pendingProfileWaiver, postProfileWaiver } from '../src/league/profile-waivers';
import type { LeagueState } from '../src/league/state';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';

const home = 'npb-c01', first = 'npb-c02', second = 'npb-c03';
beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });

/** A small administrative fixture, not a completed/full playable organization. */
function fixture(): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.teams = s.teams.filter((team) => [home, first, second].includes(team.id));
  s.phase = 'regular';
  s.schedule = [{ id: 'opening', date: '2026-04-01', home, away: first }, { id: 'next', date: '2026-04-10', home, away: second }];
  s.next = 1;
  s.futures = { teams: [], schedule: [], next: 0, scores: [], lines: {}, training: {} };
  for (const p of Object.values(s.players)) p.contract = { teamId: p.teamId!, kind: 'standard', signedIn: 2025, signingBonus: 0, salaries: [{ season: 2026, amount: 1_000 }] };
  s.profileCalendar = { year: 2026, date: '2026-04-07', closedThrough: '2026-04-07', completed: [] };
  return s;
}
function waivered(s: LeagueState) {
  const id = s.rosters[home]!.futures[0]!;
  postProfileWaiver(s, id, '2026-04-01');
  claimProfileWaiver(s, id, first, '2026-04-02');
  claimProfileWaiver(s, id, second, '2026-04-02');
  return id;
}
function unsigned(s: LeagueState) {
  s.profileDraftRights = { prospect: { id: 'prospect', teamId: home, draftYear: 2025, selectedOn: '2025-10-22', overall: 1, round: 1, kind: 'registered', pathway: 'ordinary', expiresOn: '2026-04-08', state: 'held', bonus: 1_000 } };
}

it('keeps a claim pending through its last game and uses the completed deadline-day standings', () => {
  const s = fixture(), id = waivered(s);
  s.scores = [{ id: 'prior', date: '2026-04-07', home: first, away: second, hs: 2, as: 1 }];
  beginProfileGameDay(s, '2026-04-08');
  expect(pendingProfileWaiver(s, id)).toBe(true); expect(s.players[id]!.teamId).toBe(home);
  s.scores.push({ id: 'deadline', date: '2026-04-08', home: first, away: second, hs: 1, as: 2 });
  finishProfileGameDay(s, '2026-04-08');
  expect(s.players[id]!.teamId).toBe(first); // tied after today's score; stable ID wins
  expect(s.profileWaiverHistory?.[0]).toMatchObject({ resolved: '2026-04-08', to: first, outcome: 'claimed' });
  expect(s.profileCalendar?.closedThrough).toBe('2026-04-08');
  const saved = JSON.parse(JSON.stringify(s)) as LeagueState, before = JSON.stringify(saved);
  beginProfileGameDay(saved, '2026-04-08'); finishProfileGameDay(saved, '2026-04-08');
  expect(JSON.stringify(saved)).toBe(before);
});

it('visits skipped dates in order, expires rights only after their last day and resumes without replay', () => {
  const s = fixture(), id = waivered(s); unsigned(s);
  const activities: { date: string; pending: boolean; right: string }[] = [];
  beginProfileGameDay(s, '2026-04-10', (date) => {
    expect(s.profileCalendar?.date).toBe(date);
    activities.push({ date, pending: pendingProfileWaiver(s, id), right: s.profileDraftRights!.prospect!.state });
  });
  expect(activities).toEqual([{ date: '2026-04-08', pending: true, right: 'held' }, { date: '2026-04-09', pending: false, right: 'expired' }]);
  expect(s.profileWaiverHistory?.[0]?.resolved).toBe('2026-04-08');
  const saved = JSON.parse(JSON.stringify(s)) as LeagueState;
  const resumed = vi.fn(); beginProfileGameDay(saved, '2026-04-10', resumed);
  expect(resumed).not.toHaveBeenCalled(); expect(saved.profileCalendar?.date).toBe('2026-04-10');
  expect(() => beginProfileGameDay(saved, '2026-04-09')).toThrow(/backwards/);
});

it('advances regular rest-day credit and farm dates before resolving each day, without pre-opening credit', () => {
  const s = fixture(), id = waivered(s), active = s.rosters[first]!.active[0]!;
  s.countedThrough = '2026-04-07';
  // The calendar now rejects unplayable profile games instead of silently consuming them.
  // Supply an actual small farm lineup while retaining the waiver subject and credit assertion.
  const template = structuredClone(s.players[active]!);
  for (const teamId of [home, first]) for (let n = 0; n < 14; n++) {
    const p = structuredClone(template); p.id = `${teamId}-calendar-farm-${n}`; p.teamId = teamId;
    p.status = 'active'; p.twoWay = false; p.role = n < 5 ? 'SP' : 'IF';
    p.position = n < 5 ? null : (['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', '1B'] as const)[n - 5]!;
    p.contract = { teamId, kind: 'standard', signedIn: 2025, signingBonus: 0, salaries: [{ season: 2026, amount: 420 }] };
    s.players[p.id] = p; s.rosters[teamId]!.futures.push(p.id);
  }
  s.futures!.schedule = ['08', '09', '10'].map((day) => ({ id: `farm-${day}`, date: `2026-04-${day}`, home, away: first }));
  beginProfileSeasonDay(s, '2026-04-10');
  expect(s.countedThrough).toBe('2026-04-09'); expect(s.lines[active]!.registeredDays).toBe(2);
  expect(s.futures!.next).toBe(2); expect(s.futures!.training[id] ?? 0).toBe(0);
  finishProfileSeasonDay(s, '2026-04-10');
  expect(s.futures!.next).toBe(3); expect(s.profileCalendar?.closedThrough).toBe('2026-04-10');
  const spring = fixture(); spring.profileCalendar = { year: 2026, date: '2026-03-27', completed: [] };
  beginProfileSeasonDay(spring, '2026-04-01');
  expect(spring.countedThrough).toBeNull(); expect(spring.lines).toEqual({});
});

it('connects the shared regular-game entry point to the actual date and pending expiry', () => {
  const s = fixture(), id = waivered(s); unsigned(s);
  s.teams = (buildNpbProfileFixture().snapshot!.state as LeagueState).teams;
  playDay(s);
  expect(s.profileCalendar).toMatchObject({ date: '2026-04-10', closedThrough: '2026-04-10' });
  expect(s.next).toBe(s.schedule.length); expect(s.profileDraftRights!.prospect!.state).toBe('expired');
  expect(pendingProfileWaiver(s, id)).toBe(false); expect(s.profileWaiverHistory?.[0]?.resolved).toBe('2026-04-08');
});

it('connects postseason dates without awarding regular-season registration credit', () => {
  const s = fixture(), id = waivered(s); s.phase = 'postseason'; s.countedThrough = '2026-04-07';
  s.bracket = { year: 2026, mode: 'one', stage: 3, seeds: [home, first], done: false, live: [{ round: 'ks', high: home, low: first, need: 4, homes: [true, true, false, false, false, true, true], date: '2026-04-10', i: 0, hw: 0, lw: 0, games: [] }] };
  postseasonDay(s);
  expect(s.profileCalendar).toMatchObject({ date: '2026-04-10', closedThrough: '2026-04-10' });
  expect(s.countedThrough).toBe('2026-04-07'); expect(pendingProfileWaiver(s, id)).toBe(false);
});

it('leaves all state untouched when the active profile has no calendar policy', () => {
  const s = fixture(), before = JSON.stringify(s); setEra(null);
  const rest = vi.fn(); beginProfileGameDay(s, '2026-04-10', rest); finishProfileGameDay(s, '2026-04-10');
  expect(rest).not.toHaveBeenCalled(); expect(JSON.stringify(s)).toBe(before);
});
