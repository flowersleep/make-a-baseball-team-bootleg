import { afterEach, expect, it } from 'vitest';
import { setEra } from '../src/league/era';
import { fieldingOf } from '../src/league/fielding';
import { platoonFactor } from '../src/league/pitches';
import { nextDate, nextProgressDate } from '../src/league/actions';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';
import type { Player } from '../src/model/types';

afterEach(() => setEra(null));

it('reuses only unchanged MLB rating inputs and matches the uncached formulas after edits', () => {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  for (const original of Object.values(s.players).slice(0, 20)) {
    const p = structuredClone(original);
    const edits: ((p: Player) => void)[] = [
      () => {}, p => { p.velocity = (p.velocity ?? 142) + 9; },
      p => { p.origin.kind = 'foreign'; p.role = 'RP'; },
      p => { p.custom = { ...p.custom, fastball: 'CUT', pitches: [{ type: 'SL', offset: 5, usage: 0.6 }] }; },
      p => { p.hidden.current.defense = 42; p.hidden.current.speed = 67; p.position = 'C'; },
      p => { p.custom = { ...p.custom, field: { range: 71, arm: 45, frame: 64 } }; },
      p => { p.id += '-changed'; p.role = 'IF'; p.hidden.current.breaking = undefined; },
    ];
    for (const edit of edits) {
      edit(p);
      setEra({ league: 'kbo' });
      const expected = { fielding: fieldingOf(p), platoon: platoonFactor(p) };
      setEra({ league: 'mlb' });
      for (let repeat = 0; repeat < 2; repeat++) expect({ fielding: fieldingOf(p), platoon: platoonFactor(p) }).toEqual(expected);
    }
  }
});

it('shows the next civil MLB day while retaining game dates for game-based actions and KBO', () => {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.league = 'mlb'; s.phase = 'regular'; s.next = 0; delete s.exhibition;
  s.schedule = [{ id: 'next', date: '2026-07-17', home: s.teams[0]!.id, away: s.teams[1]!.id }];
  s.profileCalendar = { year: 2026, date: '2026-07-12', closedThrough: '2026-07-12', completed: [] };
  expect(nextDate(s)).toBe('2026-07-17');
  expect(nextProgressDate(s)).toBe('2026-07-13');
  s.profileCalendar.date = '2026-07-14'; // A pending decision resumes the same open date.
  expect(nextProgressDate(s)).toBe('2026-07-14');
  s.profileCalendar.closedThrough = '2026-07-16';
  expect(nextProgressDate(s)).toBe('2026-07-17');
  s.league = 'kbo'; s.profileCalendar.closedThrough = '2026-07-12';
  expect(nextProgressDate(s)).toBe(nextDate(s));
});
