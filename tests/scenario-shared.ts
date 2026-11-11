import { apply, regularOver } from '../src/league/actions';
import { autoDecision } from '../src/league/expansion';
import { setEra } from '../src/league/era';
import { withScenario, type ScenarioId } from '../src/league/scenarios';
import { type ExpansionSettings, type LeagueState } from '../src/league/state';
import { mlbPlaySettings } from './mlb-shared';
import { npbPlaySettings } from './npb-shared';
import { manageRescueRoster, manageWardRoster } from './scenario-rescue-management';
import { champion } from '../src/league/postseason';
import { stateProblem } from '../src/save/check';

/** Public founding/decision actions, including the real rescue handover and fantasy winter. */
export function playScenario(initial: LeagueState, scenario: ScenarioId, observe?: (state: LeagueState) => void) {
  const s = structuredClone(initial); setEra(s);
  apply(s, { kind: 'toFounding' });
  const base: ExpansionSettings = s.league === 'mlb' ? mlbPlaySettings() : s.league === 'npb' ? npbPlaySettings()
    : { name: '테스트 코멧츠', short: '코멧츠', color: '#6255A4', cityId: 'suwon', parentType: 'midsize', parentName: '테스트 산업',
      stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null, firing: false };
  apply(s, { kind: 'found', settings: withScenario(base, scenario) });
  observe?.(s);
  const decisions: Record<string, number> = {};
  if (scenario === 'rescue') { apply(s, { kind: 'rogue' }); observe?.(s); }
  const target = scenario === 'rescue' ? s.user!.scenario!.takeover! + 1 : s.user!.firstTeamYear;
  let guard = 0, managed = false;
  while (++guard < 20_000) {
    if (s.year === target && s.phase === 'postseason' && s.bracket?.done) break;
    if (!managed && scenario === 'rescue' && s.year === target && s.phase === 'regular' && !s.pending) {
      decisions.rescueTrades = manageRescueRoster(s); managed = true;
    }
    if (s.pending) {
      const input = autoDecision(s);
      if (!input) throw new Error(`Missing decision ${s.year}/${s.pending.kind}`);
      // This is the existing scout delegation button, not a substitute draft implementation.
      if (input.kind === 'fantasyPick') input.autoUntil = s.offseason!.fantasy!.rounds;
      decisions[input.kind] = (decisions[input.kind] ?? 0) + 1;
      apply(s, { kind: 'decide', input });
    } else if (s.phase === 'regular' && !regularOver(s)) {
      try { apply(s, { kind: 'regularEnd' }); }
      catch (error) {
        if (!manageWardRoster(s, error)) throw error;
        decisions.wardReleases = (decisions.wardReleases ?? 0) + 1;
      }
    }
    else if (s.phase === 'regular' || s.phase === 'postseason' && !s.bracket?.done) apply(s, { kind: 'postseason' });
    else apply(s, { kind: 'nextSeason' });
  }
  if (guard >= 20_000) throw new Error(`Scenario stalled: ${s.year}/${s.phase}/${s.pending?.kind}`);
  const problem = stateProblem(s);
  if (problem) throw new Error(`Scenario save: ${problem}`);
  return { state: s, year: target, champion: champion(s), games: s.scores.length,
    farmGames: s.futures?.scores.length ?? 0, decisions, guard };
}
