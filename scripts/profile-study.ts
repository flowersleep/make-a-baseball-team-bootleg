import { apply, regularOver } from '../src/league/actions';
import { autoDecision } from '../src/league/expansion';
import { setEra } from '../src/league/era';
import { champion } from '../src/league/postseason';
import { isPitcher } from '../src/league/players';
import { registeredIds, type ExpansionSettings, type LeagueState } from '../src/league/state';
import { createMajorOwnershipIndex } from '../src/league/profile-major-ownership';
import { majorReserveProblem, majorRosterLimits } from '../src/league/profile-major-roster';
import { profileRosterProblem } from '../src/league/profile-registration';
import { profileCalendarDate } from '../src/league/profile-calendar';
import { stateProblem } from '../src/save/check';
import { collectProfileMetrics, type ProfileAnnual } from './profile-metrics';
import { manageStudyTeam } from './profile-management';

export interface ProfileStudyReport {
  league: string; seed: string; years: number; status: 'running' | 'complete' | 'failed'; error?: string;
  annual: ProfileAnnual[]; rosterChecks: number; decisions: Record<string, number>;
  negativeCash: Record<number, { club: string; negativeDays: number }[]>;
  milliseconds: number;
}
/** The production founding and daily actions. No fabricated replacements or skipped farm games. */
export function playProfileStudy(s: LeagueState, settings: ExpansionSettings, years: number,
  report: (row: ProfileStudyReport) => void): { state: LeagueState; result: ProfileStudyReport } {
  setEra(s);
  const result: ProfileStudyReport = { league: s.league ?? 'kbo', seed: s.seed, years, status: 'running',
    annual: [], rosterChecks: 0, decisions: {}, negativeCash: {}, milliseconds: 0 };
  const started = performance.now();
  let measuredYear = -1, cursor = 0, extra = 0;
  let managedYear = -1;
  const save = () => { result.milliseconds = performance.now() - started; report(result); };
  try {
    apply(s, { kind: 'toFounding' }); apply(s, { kind: 'found', settings });
    const first = s.user!.firstTeamYear, end = first + years;
    for (let guard = 0; s.year < end && guard < years * 1500 + 3000; guard++) {
      if (s.league === 'mlb' && s.phase === 'regular' && !s.pending && s.year >= first && managedYear !== s.year) {
        managedYear = s.year;
        result.decisions.studyOpeningTrades = (result.decisions.studyOpeningTrades ?? 0) + manageStudyTeam(s);
      }
      if (s.pending) {
        const input = autoDecision(s);
        if (!input) throw new Error(`No shared decision: ${s.year}/${s.pending.kind}`);
        result.decisions[input.kind] = (result.decisions[input.kind] ?? 0) + 1;
        apply(s, { kind: 'decide', input });
      } else if (s.phase === 'regular' && !regularOver(s)) {
        const progress = () => [s.year, s.next, s.schedule[s.next]?.date, s.schedule[s.next]?.id,
          s.profileCalendar?.date, s.profileCash?.through, s.exhibition?.next].join('|');
        const old = progress();
        apply(s, { kind: 'days', days: 1 });
        if (!s.pending && old === progress())
          throw new Error(`Daily action stalled: ${s.year}/${s.schedule[s.next]?.date}`);
      } else if (s.phase === 'regular') {
        if (s.year >= first) { result.annual.push(collectProfileMetrics(s, extra)); save(); }
        apply(s, { kind: 'postseason' });
      } else if (s.phase === 'postseason' && !s.bracket?.done) apply(s, { kind: 'postseason' });
      else if (s.phase === 'postseason') {
        const annual = result.annual.find(row => row.year === s.year);
        if (annual) annual.champion = champion(s) ?? null;
        const problem = stateProblem(s); if (problem) throw new Error(`Saved state: ${problem}`);
        apply(s, { kind: 'nextSeason' });
      } else throw new Error(`Winter stalled: ${s.year}/${s.offseason?.step}`);
      if (s.year !== measuredYear) { measuredYear = s.year; cursor = 0; extra = 0; }
      if (s.phase === 'regular' && s.year >= first) {
        while (cursor < s.scores.length) {
          const game = s.scores[cursor++]!, box = s.boxes?.[game.id];
          if (!box) throw new Error(`Missing daily box: ${game.id}`);
          if (box.innings > 9) extra++;
        }
        const date = s.league ? profileCalendarDate(s) : s.schedule[s.next]?.date ?? `${s.year}-10-31`;
        const ownership = s.league === 'mlb' ? createMajorOwnershipIndex(s) : undefined;
        for (const club of s.teams) {
          const roster = s.rosters[club.id]; if (!roster) continue;
          if (s.league === 'mlb') {
            const reserve = s.majorRoster!.reserve[club.id]!, limits = majorRosterLimits(s, date)!;
            const problem = majorReserveProblem(s, club.id, reserve, ownership);
            if (problem) throw new Error(`Reserve: ${date}/${club.id}/${problem.kind}`);
            if (roster.active.length > limits.active || roster.active.some(id => !reserve.includes(id)) ||
                roster.active.filter(id => isPitcher(s.players[id]!)).length > limits.pitchers)
              throw new Error(`Active list: ${date}/${club.id}`);
          } else if (s.league === 'npb') {
            if (registeredIds(s, club.id).length > 70) throw new Error(`Registered list: ${date}/${club.id}`);
            if (s.year >= (club.firstTeamFrom ?? Infinity)) {
              const problem = profileRosterProblem(s, club.id, roster.active, 'registered');
              if (problem) throw new Error(`Registration: ${date}/${club.id}/${problem.kind}`);
            }
          }
          result.rosterChecks++;
        }
      }
      if (s.profileCash) for (const [year, row] of Object.entries(s.profileCash.solvency)) {
        const clubs = Object.entries(row.clubs).filter(([id]) => id !== s.user!.teamId)
          .map(([club, value]) => ({ club, negativeDays: value.negativeDays }));
        result.negativeCash[Number(year)] = clubs;
        if (clubs.filter(row => row.negativeDays > 30).length >= 4) throw new Error(`CPU cash stop: ${year}`);
      }
    }
    if (s.year !== end || result.annual.length !== years) throw new Error('Season completion guard');
    const finalProblem = stateProblem(s);
    if (finalProblem) throw new Error(`Final saved state: ${finalProblem}`);
    result.status = 'complete'; save(); return { state: s, result };
  } catch (error) {
    result.status = 'failed'; result.error = error instanceof Error ? error.stack ?? error.message : String(error);
    save(); throw error;
  }
}
