import { beforeAll, afterAll, expect, it } from 'vitest';
import { createLeague } from '../src/league/history';
import { setEra } from '../src/league/era';
import { COMMON_SCENARIOS } from '../src/rules/scenarios';
import { playScenario } from './scenario-shared';
import type { LeagueState } from '../src/league/state';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
let initial: LeagueState, restore: (() => void) | undefined;
beforeAll(() => { restore = registerProfileForTest(MLB_PROFILE); initial = createLeague('mlb-finance-history', undefined, 0, false, undefined, { league: 'mlb' }); }, 600_000);
afterAll(() => { setEra(null); restore?.(); });
for (const scenario of COMMON_SCENARIOS) it(`plays mlb ${scenario} through the first user season and postseason`, () => {
  const run = playScenario(initial, scenario);
  expect(run.games).toBe(2592);
  expect(run.champion).toBeTruthy();
  expect(run.state.user!.settings.scenario).toBe(scenario);
  if (scenario === 'fantasy') {
    expect(run.decisions.fantasyPick).toBeGreaterThan(0);
    // Founding and the redraft winter both use the ordinary contract market.
    expect(run.decisions.faRound).toBeGreaterThan(1);
  }
  if (scenario === 'rescue') expect(run.state.user!.scenario!.takeover).toBeLessThan(run.year);
}, 600_000);
