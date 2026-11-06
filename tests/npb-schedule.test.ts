import { expect, it } from 'vitest';
import { npbSchedulePlan, NPB_BASE_SIDES } from '../src/rules/profiles/npb-schedule';
import { profileSchedule } from '../src/league/profile-schedule';

for (const expansion of [false, true]) it(`builds the adopted NPB ${expansion ? 14 : 12}-club matrix and calendar`, () => {
  const ids = [...Object.keys(NPB_BASE_SIDES), ...(expansion ? ['expansion', 'rival'] : [])];
  const sides = [...Object.values(NPB_BASE_SIDES), ...(expansion ? [0, 1] : [])];
  const shape = npbSchedulePlan({ teamIds: ids, year: 2026, seed: 'npb-calendar', sides });
  if (shape.opponents.kind !== 'matrix') throw new Error('Expected matrix');
  const counts = shape.opponents.counts;
  for (let a = 0; a < ids.length; a++) {
    expect(counts[a]!.reduce((sum, n) => sum + n, 0)).toBe(143);
    expect(counts[a]!.filter((n, b) => sides[b] === sides[a] && b !== a).sort()).toEqual(expansion ? [20, 20, 20, 20, 21, 21] : [25, 25, 25, 25, 25]);
    ids.forEach((_, b) => expect(counts[a]![b]).toBe(counts[b]![a]));
  }
  for (const seed of ['npb-calendar-a', 'npb-calendar-b', 'npb-calendar-c']) {
    const games = profileSchedule(ids, 2026, seed, shape);
    expect(games).toEqual(profileSchedule(ids, 2026, seed, shape));
    expect(games).toHaveLength(ids.length * 143 / 2);
    for (const id of ids) {
      const own = games.filter((g) => g.home === id || g.away === id);
      expect(own).toHaveLength(143);
      expect(new Set(own.map((g) => g.date)).size).toBe(143);
      expect([71, 72]).toContain(own.filter((g) => g.home === id).length);
    }
    for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
      const pair = games.filter((g) => [g.home, g.away].includes(ids[a]!) && [g.home, g.away].includes(ids[b]!));
      expect(pair).toHaveLength(counts[a]![b]!);
      expect(Math.abs(pair.filter((g) => g.home === ids[a]).length * 2 - pair.length)).toBeLessThanOrEqual(1);
      if (sides[a] !== sides[b]) expect(pair.every((g) => g.date >= '2026-05-24' && g.date <= '2026-06-20')).toBe(true);
    }
  }
}, 30000);

it('requires explicit expansion assignments and keeps the canonical ring independent of input order', () => {
  const ids = [...Object.keys(NPB_BASE_SIDES), 'expansion', 'rival'];
  expect(() => npbSchedulePlan({ teamIds: ids, year: 2026, seed: '' })).toThrow(/assignments/);
  const shape = npbSchedulePlan({ teamIds: ids, sides: ids.map((id) => NPB_BASE_SIDES[id] ?? (id === 'expansion' ? 0 : 1)), year: 2026, seed: '' });
  const reversed = [...ids].reverse();
  expect(npbSchedulePlan({ teamIds: reversed, sides: reversed.map((id) => NPB_BASE_SIDES[id] ?? (id === 'expansion' ? 0 : 1)), year: 2026, seed: '' }).leagues).toEqual(shape.leagues);
});
