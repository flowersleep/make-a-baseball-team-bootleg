/* Paying for a facility (facility-funding.ts): the club's cash stays the default; the parent, a sponsor and the city
   pay their share, a refusal closes that way for the winter, and the comparison ranks the user's level. */
import { afterEach, expect, it, vi } from 'vitest';
const gate = vi.hoisted(() => ({ enabled: true }));
vi.mock('../src/content/flags', () => ({ clubContentEnabled: () => gate.enabled }));
import { facilityOptions, startFacility } from '../src/league/facilities';
import { fundingOptions, leagueFacilityLevels } from '../src/league/facility-funding';
import type { LeagueState } from '../src/league/state';
import { setEra } from '../src/league/era';

afterEach(() => { setEra(null); gate.enabled = true; });
function state(trust = 50, seed = 's') {
  return { seed, year: 2030, era: 0, phase: 'offseason', offseason: { year: 2030 }, teams: [], clubs: { user: { popularity: 50 } },
    user: { teamId: 'user', fund: 1e8, ledger: [], log: [], trust, settings: { parentType: 'midsize' }, facilities: {} } } as unknown as LeagueState;
}
const kind = 'gym' as const;

it('pays from the club by default and halves it with a sponsor', () => {
  const a = state(), cost = facilityOptions(a).find(o => o.kind === kind)!.cost;
  startFacility(a, kind);
  expect(a.user!.fund).toBe(1e8 - cost);
  const b = state();
  startFacility(b, kind, 'naming');
  expect(b.user!.fund).toBe(1e8 - Math.round(cost / 2));
  expect(b.clubs!.user!.popularity).toBe(49);
  expect(b.user!.facilityWorks).toHaveLength(1);
});

it('lets the parent pay it all or refuse it for the winter', () => {
  let granted = 0, refused = 0;
  for (let i = 0; i < 40; i++) {
    const s = state(70, `seed${i}`);
    startFacility(s, kind, 'parent');
    if (s.user!.facilityWorks?.length) { granted++; expect(s.user!.fund).toBe(1e8); }
    else {
      refused++;
      expect(s.user!.fundingRefused).toEqual({ year: 2030, ways: ['parent'] });
      expect(fundingOptions(s, 1000).find(o => o.id === 'parent')!.closed).toBe('refused');
    }
  }
  expect(granted).toBeGreaterThan(0);
  expect(refused).toBeGreaterThan(0);
});

it('closes the parent for a club without one, and offers only the club cash without club content', () => {
  const s = state(); s.user!.settings.parentType = 'namingRights';
  expect(fundingOptions(s, 1000).find(o => o.id === 'parent')!.closed).toBe('noParent');
  gate.enabled = false;
  expect(fundingOptions(state(), 1000).map(o => o.id)).toEqual(['fund']);
});

it('ranks the user against estimated rival levels', () => {
  const s = state();
  (s as { teams: unknown[] }).teams = ['user', 'a', 'b', 'c'].map(id => ({ id, firstTeamFrom: 1982 }));
  (s as { clubs: unknown }).clubs = { user: { popularity: 50 }, a: { popularity: 90 }, b: { popularity: 60 }, c: { popularity: 10 } };
  const rows = leagueFacilityLevels(s, kind, 2, 2);
  expect(rows).toHaveLength(4);
  expect(rows.find(r => r.teamId === 'user')).toEqual({ teamId: 'user', level: 2, estimate: false });
  expect(rows.every(r => r.level >= 0 && r.level <= 2)).toBe(true);
});
