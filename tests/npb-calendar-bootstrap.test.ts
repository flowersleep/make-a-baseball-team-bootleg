import { afterEach, expect, it, vi } from 'vitest';
import { createLeague } from '../src/league/history';
import { setEra } from '../src/league/era';

afterEach(() => { setEra(null); vi.unstubAllEnvs(); });

/** The real browser seed reached an early 2025 final and used to advance 10/22 back to 10/17.
 * Keep one native-history regression in addition to the small chronological event tests. */
it('finishes native browser-seed initialization when negotiations open before the fixed draft', () => {
  vi.stubEnv('VITE_LEAGUES', 'npb');
  const state = createLeague('npb-stage6-browser', undefined, 0, false, undefined, { league: 'npb' });
  expect(state.year).toBe(2026);
  expect(state.league).toBe('npb');
  const last = state.history.find((season) => season.year === 2025)!;
  expect(last.champion).toBeTruthy();
  expect(last.table).toHaveLength(12);
  for (const row of last.table) expect(row.w + row.l + row.t).toBe(143);
}, 300_000);
