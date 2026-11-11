import { writeFileSync } from 'node:fs';
import { beforeAll, afterAll, expect, it } from 'vitest';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import type { LeagueState } from '../src/league/state';
import { mlbInitial, runMlbPlay } from './mlb-shared';
import { hashLeague } from './golden';

let initial: LeagueState, restore: () => void;
beforeAll(() => { restore = registerProfileForTest(MLB_PROFILE); initial = mlbInitial(); }, 600_000);
afterAll(() => { setEra(null); restore?.(); });

function evidence(run: ReturnType<typeof runMlbPlay>, mode: string) {
  const path = process.env.MLB_PLAY_REPORT;
  if (path) writeFileSync(`${path}-${mode}.json`, JSON.stringify({ mode, hash: hashLeague(run.state), annual: run.annual,
    decisions: run.decisions, rosterChecks: run.rosterChecks, ghostGames: run.ghostGames,
    finalYear: run.state.year, finalPhase: run.state.phase }, null, 2) + '\n');
}

it('connects fresh history, founding, expansion, annual contracts and two full seasons with deterministic replay', () => {
  const verify = () => {
  const first = runMlbPlay(initial), hash = hashLeague(first.state);
  evidence(first, 'immediate');
  const s = first.state;
  expect(s.teams).toHaveLength(32);
  for (const id of [s.user!.teamId, s.twelve!.teamId]) expect(s.profileDistribution!.picks.filter(p => p.to === id)).toHaveLength(35);
  expect(first.rosterChecks).toBeGreaterThan(10_000);
  expect(first.ghostGames).toBeGreaterThan(0);
  for (const year of [2027, 2028]) {
    expect(first.annual.find(row => row.year === year)).toMatchObject({ majorGames: 2592, farmGames: 2400, ties: 0, postTeams: 12 });
    const season = s.history.find(row => row.year === year)!;
    expect(season.table).toHaveLength(32);
    expect(season.table.every(row => row.w + row.l === 162 && row.t === 0)).toBe(true);
    expect(season.champion).toBeTruthy();
    const ledger = s.profileMlbDraftLedger!.years[year]!;
    expect(ledger.request.basePicks).toHaveLength(640);
    expect(ledger.order).toHaveLength(640 + ledger.consumedCompensationIds.length - ledger.consumedForfeitureIds.length);
    // Exhausted college eligibility can keep signing rights until next July.
    // At the winter checkpoint, retain those rights instead of inventing expiry.
    for (const pick of Object.values(ledger.picks)) {
      const outcome = pick.outcome;
      expect(outcome.status).not.toBe('scheduled');
      if (outcome.status === 'selected') {
        expect(outcome.expiresOn >= s.profileCalendar!.date).toBe(true);
        expect(s.profileDraftRights?.[outcome.playerId]).toMatchObject({ state: 'held', draftYear: year });
      }
    }
    expect(first.annual.find(row => row.year === year)!.drafts).toBe(
      Object.values(ledger.picks).filter(pick => 'playerId' in pick.outcome).length);
    expect(s.profileAnnualCbt?.[year]?.receipts).toHaveLength(32);
    expect(s.profileMlbRule5?.[year]).toBeTruthy();
  }
  return hash;
  };
  // Do not retain two complete long-history saves while checking replay.
  const hash = verify();
  expect(hashLeague(runMlbPlay(initial).state)).toBe(hash);
}, 600_000);

it('plays the shared preparation year with both farms before the two major seasons', () => {
  const run = runMlbPlay(initial, 'afterFutures'); evidence(run, 'afterFutures');
  expect(run.state.user!.firstTeamYear).toBe(2028);
  expect(run.state.history.find(row => row.year === 2027)!.table).toHaveLength(30);
  expect(run.annual.find(row => row.year === 2027)!.farmGames).toBe(2400);
  for (const year of [2028, 2029]) expect(run.state.history.find(row => row.year === year)!.table).toHaveLength(32);
}, 600_000);
