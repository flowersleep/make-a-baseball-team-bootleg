import { createLeague } from '../src/league/history';
import { apply, regularOver } from '../src/league/actions';
import { autoDecision } from '../src/league/expansion';
import { setEra } from '../src/league/era';
import { registeredIds, type ExpansionSettings, type LeagueState } from '../src/league/state';
import { profileRosterProblem } from '../src/league/profile-registration';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';
import { isPitcher } from '../src/league/players';

export const NPB_PLAY_SEED = 'npb-shared-play';
export const npbInitial = () => createLeague(NPB_PLAY_SEED, undefined, -2, false, undefined, { league: 'npb' });
export const npbPlaySettings = (): ExpansionSettings => ({
  name: '시즈오카 코멧츠', short: '코멧츠', color: '#6255A4', cityId: NPB_CITIES[0]!.id,
  parentType: 'midsize', parentName: '테스트 산업', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null,
  profileAssignment: { league: 'central', farmGroup: 'east' },
});

export function runNpbPlay(initial: LeagueState, promotion: ExpansionSettings['promotion'] = 'immediate') {
  const s = structuredClone(initial); setEra(s);
  apply(s, { kind: 'toFounding' });
  apply(s, { kind: 'found', settings: { ...npbPlaySettings(), promotion } });
  let decisions = 0, rosterChecks = 0;
  const measured = new Set<number>(), pitchingBat = { ab: 0, h: 0, seasons: [] as number[] };
  const annual: { year: number; farmGames: number; majorGames: number; postGames: number; drafts: number }[] = [];
  const target = s.user!.firstTeamYear + 2;
  for (let guard = 0; guard < 5_000 && !(s.year === target && s.phase === 'regular'); guard++) {
    if (s.pending) {
      const input = autoDecision(s);
      if (!input) throw new Error(`No automatic answer: ${s.pending.kind}`);
      apply(s, { kind: 'decide', input }); decisions++;
    } else if (s.phase === 'regular' && !regularOver(s)) apply(s, { kind: 'regularEnd' });
    else if (s.phase === 'regular') {
      if (!measured.has(s.year)) {
        measured.add(s.year);
        for (const [id, line] of Object.entries(s.lines)) if (isPitcher(s.players[id]!) && !s.players[id]!.twoWay && line.bat) {
          pitchingBat.ab += line.bat.ab; pitchingBat.h += line.bat.h;
        }
        pitchingBat.seasons.push(s.year);
        annual.push({ year: s.year, farmGames: s.futures?.scores.length ?? 0, majorGames: s.scores.length, postGames: 0, drafts: 0 });
      }
      apply(s, { kind: 'postseason' });
      annual.at(-1)!.postGames = s.postseason.reduce((sum, series) => sum + series.games.length, 0);
    } else apply(s, { kind: 'nextSeason' });
    for (const team of s.teams) {
      if (registeredIds(s, team.id).length > 70) throw new Error(`Regular roster overflow: ${s.year}/${team.id}/${s.pending?.kind ?? s.phase}`);
      if (s.phase === 'regular' && s.year >= (team.firstTeamFrom ?? Infinity)) {
        const problem = profileRosterProblem(s, team.id, s.rosters[team.id]!.active, 'registered');
        if (problem) throw new Error(`Registration violation: ${s.year}/${team.id}/${problem.kind}`);
        rosterChecks++;
      }
    }
  }
  if (s.year !== target || s.phase !== 'regular') throw new Error(`NPB progress guard exceeded at ${s.year}/${s.phase}/${s.pending?.kind}`);
  const checkFinite = (value: unknown, path: string): void => {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`Non-finite saved number: ${path}`);
    if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) checkFinite(item, `${path}.${key}`);
  };
  checkFinite(s, 'league');
  for (const row of annual) {
    row.drafts = (s.draftLog ?? []).filter((pick) => pick.year === row.year).length;
    row.postGames = s.history.find((season) => season.year === row.year)?.series.reduce((sum, series) => sum + series.games.length, 0) ?? row.postGames;
  }
  return { state: s, decisions, rosterChecks, pitchingBat, annual };
}
