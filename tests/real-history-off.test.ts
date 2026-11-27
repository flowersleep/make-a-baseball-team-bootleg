/* With the club content off the league is the original's: no real seasons are written (real-history.ts). */
import { expect, it, vi } from 'vitest';
vi.mock('../src/content/flags', () => ({ clubContentEnabled: () => false }));
import { createLeague } from '../src/league/history';

it('leaves the original game alone with the club content off', () => {
  const s = createLeague('real-history-off');
  expect(s.history.some((h) => h.real)).toBe(false);
  expect(Math.min(...s.history.map((h) => h.year))).toBeGreaterThan(1982);
}, 600_000);
