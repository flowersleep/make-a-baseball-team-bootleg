import { createLeague } from '../src/league/history';
import { apply, regularOver } from '../src/league/actions';
import { autoDecision } from '../src/league/expansion';
import { setEra } from '../src/league/era';
import { type ExpansionSettings, type LeagueState } from '../src/league/state';
import { createMajorOwnershipIndex } from '../src/league/profile-major-ownership';
import { majorReserveProblem, majorRosterLimits } from '../src/league/profile-major-roster';
import { profileCalendarDate } from '../src/league/profile-calendar';
import { profileSavedFinanceProblem } from '../src/league/profile-finance-validation';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { isPitcher } from '../src/league/players';

export const MLB_PLAY_SEED = 'mlb-finance-history';
export const mlbInitial = () => createLeague(MLB_PLAY_SEED, undefined, 0, false, undefined, { league: 'mlb' });
export const mlbPlaySettings = (): ExpansionSettings => ({
  name: 'Portland Pilots', short: 'Pilots', color: '#573a72', cityId: 'portland', parentType: 'midsize',
  parentName: 'Owner', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null,
  firing: false, financePlan: 'standard',
});

/** The public daily actions and the same decisions the common UI sends. No generated
 * replacement roster, skipped AAA game or synthetic cash repair is used here. */
export function runMlbPlay(initial: LeagueState, promotion: ExpansionSettings['promotion'] = 'immediate', seasons = 2) {
  const s = structuredClone(initial); setEra(s);
  apply(s, { kind: 'toFounding' });
  apply(s, { kind: 'found', settings: { ...mlbPlaySettings(), promotion } });
  const target = s.user!.firstTeamYear + seasons;
  const decisions: Record<string, number> = {}, ghostGames = new Set<string>();
  const inspectedPbp = new WeakSet<object>();
  const annual: { year: number; majorGames: number; farmGames: number; ties: number; postTeams: number; drafts: number }[] = [];
  let rosterChecks = 0;
  const auto = () => {
    const input = autoDecision(s);
    if (!input) throw new Error(`Missing common decision: ${s.year}/${s.pending?.kind}`);
    decisions[input.kind] = (decisions[input.kind] ?? 0) + 1;
    apply(s, { kind: 'decide', input });
  };
  for (let guard = 0; s.year < target && guard < 10_000; guard++) {
    if (s.pending) { auto(); continue; }
    if (s.phase === 'regular' && !regularOver(s)) {
      const oldNext = s.next, oldDate = profileCalendarDate(s), oldClosed = s.profileCash?.through;
      apply(s, { kind: 'days', days: 1 });
      if (!s.pending && s.next === oldNext && profileCalendarDate(s) === oldDate && s.profileCash?.through === oldClosed)
        throw new Error(`Daily action stalled: ${s.year}/${oldDate}`);
      const index = createMajorOwnershipIndex(s), date = profileCalendarDate(s), limits = majorRosterLimits(s, date)!;
      for (const team of s.teams) {
        const reserve = s.majorRoster!.reserve[team.id]!;
        const problem = majorReserveProblem(s, team.id, reserve, index);
        if (problem) throw new Error(`Reserve violation: ${date}/${team.id}/${problem.kind}`);
        if (s.year < (team.firstTeamFrom ?? 0)) continue;
        const active = s.rosters[team.id]!.active;
        // Injury availability is checked by the engine before each game. A player
        // hurt during today's game may still be on today's registered roster.
        if (active.length > limits.active || active.some(id => !reserve.includes(id)) ||
            active.filter(id => isPitcher(s.players[id]!)).length > limits.pitchers)
          throw new Error(`Active roster violation: ${date}/${team.id}`);
        rosterChecks++;
      }
      for (const [id, events] of Object.entries(s.pbp ?? {})) {
        if (inspectedPbp.has(events)) continue;
        inspectedPbp.add(events);
        if (events.some(e =>
        [...(e.trace?.before ?? []), ...(e.trace?.play ? [e.trace.play] : []), ...(e.trace?.after ?? [])]
          .some(trace => trace.kind === 'placedRunner' && trace.inning >= 10 && !!trace.after.bases[1]))) ghostGames.add(`${s.year}:${id}`);
      }
      continue;
    }
    if (s.phase === 'regular') {
      annual.push({ year: s.year, majorGames: s.scores.length, farmGames: s.futures?.scores.length ?? 0,
        ties: s.scores.filter(g => g.hs === g.as).length, postTeams: 0, drafts: 0 });
      if (process.env.MLB_PLAY_REPORT) console.info(`MLB ${promotion}: ${s.year} regular/AAA complete`);
      apply(s, { kind: 'postseason' });
    } else if (s.phase === 'postseason' && s.bracket && !s.bracket.done) apply(s, { kind: 'postseason' });
    else if (s.phase === 'postseason') {
      annual.at(-1)!.postTeams = s.bracket?.seeds.length ?? 0;
      apply(s, { kind: 'nextSeason' });
    } else throw new Error(`Winter stalled: ${s.year}/${s.offseason?.step}`);
  }
  if (s.year !== target || s.phase !== 'regular') throw new Error(`Season guard exceeded: ${s.year}/${s.phase}`);
  for (const row of annual) row.drafts = (s.draftLog ?? []).filter(pick => pick.year === row.year).length;
  const problem = profileSavedFinanceProblem(s, MLB_PROFILE);
  if (problem) throw new Error(`Saved finance: ${problem}`);
  return { state: s, annual, decisions, rosterChecks, ghostGames: ghostGames.size };
}
