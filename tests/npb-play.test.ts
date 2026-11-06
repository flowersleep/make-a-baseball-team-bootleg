import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { npbInitial, runNpbPlay } from './npb-shared';
import { hashLeague } from './golden';
import type { LeagueState } from '../src/league/state';

/** Optional evidence for the stage report; no simulation state or expected result is changed. */
function recordPlay(run: ReturnType<typeof runNpbPlay>, mode: string): void {
  const path = process.env.NPB_PLAY_REPORT;
  if (!path) return;
  writeFileSync(`${path}-${mode}.json`, JSON.stringify({ mode, hash: hashLeague(run.state), decisions: run.decisions, rosterChecks: run.rosterChecks,
    finalYear: run.state.year, finalPhase: run.state.phase, annual: run.annual,
    pitcherBatting: { ...run.pitchingBat, average: run.pitchingBat.h / run.pitchingBat.ab } }, null, 2) + '\n');
}

let initial: LeagueState;
beforeAll(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); initial = npbInitial(); }, 300_000);
afterAll(() => { setEra(null); vi.unstubAllEnvs(); });

it('connects native history, founding, drafts, contracts and two full seasons with deterministic replay', () => {
  const first = runNpbPlay(initial), second = runNpbPlay(initial), s = first.state;
  expect(hashLeague(s)).toBe(hashLeague(second.state));
  recordPlay(first, 'immediate');
  expect(s.teams).toHaveLength(14);
  expect(first.decisions).toBeGreaterThan(20); expect(first.rosterChecks).toBeGreaterThan(20);
  expect(s.profileDistribution?.picks.filter((p) => p.to === s.user!.teamId)).toHaveLength(12);
  expect(s.profileDistribution?.picks.filter((p) => p.to === s.twelve!.teamId)).toHaveLength(12);
  for (const year of [2025, 2026]) {
    const season = s.history.find((row) => row.year === year)!;
    expect(season.table).toHaveLength(14);
    for (const row of season.table) expect(row.w + row.l + row.t).toBe(143);
    expect(season.table.some((row) => row.t > 0)).toBe(true);
    expect(season.champion).toBeTruthy();
    const row = first.annual.find((row) => row.year === year)!;
    expect(row.majorGames).toBe(14 * 143 / 2); expect(row.farmGames).toBe(14 * 140 / 2);
    expect(row.postGames).toBeGreaterThan(10); expect(row.drafts).toBeGreaterThan(100);
  }
  expect(first.pitchingBat.ab).toBeGreaterThan(100);
  console.log('NPB forced no-DH pitcher batting', JSON.stringify({ ...first.pitchingBat, average: first.pitchingBat.h / first.pitchingBat.ab }));
}, 300_000);

it('keeps both farms in the preparation year before both clubs enter the majors', () => {
  const run = runNpbPlay(initial, 'afterFutures');
  recordPlay(run, 'afterFutures');
  expect(run.state.user!.firstTeamYear).toBe(2026);
  const preparation = run.state.history.find((row) => row.year === 2025)!;
  expect(preparation.table).toHaveLength(12);
  expect(run.annual.find((row) => row.year === 2025)!.farmGames).toBe(14 * 140 / 2);
  for (const year of [2026, 2027]) expect(run.state.history.find((row) => row.year === year)!.table).toHaveLength(14);
}, 300_000);
