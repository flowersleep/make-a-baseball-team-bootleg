import { beforeAll, afterAll, expect, it } from 'vitest';
import { createLeague } from '../src/league/history';
import { setEra } from '../src/league/era';
import { COMMON_SCENARIOS } from '../src/rules/scenarios';
import { playScenario } from './scenario-shared';
import type { LeagueState } from '../src/league/state';
import { registerProfileForTest } from '../src/rules/profile';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
let initial: LeagueState, restore: (() => void) | undefined;
beforeAll(() => { restore = registerProfileForTest(NPB_PROFILE); initial = createLeague('npb-shared-play', undefined, -2, false, undefined, { league: 'npb' }); }, 600_000);
afterAll(() => { setEra(null); restore?.(); });
for (const scenario of COMMON_SCENARIOS) it(`plays npb ${scenario} through the first user season and postseason`, () => {
  const run = playScenario(initial, scenario);
  expect(run.games).toBe(1001);
  expect(run.champion).toBeTruthy();
  expect(run.state.user!.settings.scenario).toBe(scenario);
  if (scenario === 'fantasy') expect(run.decisions.fantasyPick).toBeGreaterThan(0);
  if (scenario === 'rescue') expect(run.state.user!.scenario!.takeover).toBeLessThan(run.year);
}, 600_000);
