/* The winter to-do list follows the game's own offseason order and marks where the winter stands. */
import { expect, it } from 'vitest';
import { seasonTodo } from '../src/ui/SeasonTodo';
import { OFFSEASON_STEPS } from '../src/league/offseason';
import type { LeagueState } from '../src/league/state';

it('lists the KBO winter in the engine order with done, current and next steps', () => {
  const step = OFFSEASON_STEPS.indexOf('freeAgency');
  const items = seasonTodo({ offseason: { year: 2030, step, done: [], released: [] } } as unknown as LeagueState);
  expect(items.map(x => x.id)).toEqual([...OFFSEASON_STEPS]);
  expect(items.slice(0, step).every(x => x.state === 'done')).toBe(true);
  expect(items[step]!.state).toBe('now');
  expect(items.slice(step + 1).every(x => x.state === 'next')).toBe(true);
});

it('lists every step as ahead before the winter starts', () => {
  const items = seasonTodo({ phase: 'offseason' } as unknown as LeagueState);
  expect(items).toHaveLength(OFFSEASON_STEPS.length);
  expect(items.every(x => x.state === 'next')).toBe(true);
});

it('shows nothing outside the winter', () => {
  expect(seasonTodo({} as LeagueState)).toEqual([]);
});
