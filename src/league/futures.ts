import { emergencyFarmPitcher } from './manager';
import { profileSchedule } from './profile-schedule';
import { profileActivityBlocked } from './profile-registration';
/* The futures league (퓨처스리그) and the split of each club below the first team.

   From 2026 every club's futures squad plays, and so does 상무, fielded by the players serving there.
   The simulated history before 2026 has no futures games (it only builds the league), so growth then
   does not depend on playing time. Players who are neither on the first team nor in the futures squad
   are in the third squad (잔류군): injured players rehab there and the rest train (RULES.md §6). */
import { rulesFor } from '../rules/history';
import { rng } from '../draftroom';
import type { Player, PlayerId, TeamId } from '../model/types';
import { futuresGamesFor } from '../rules/profile';
import { ageIn, currentValue, futureValue, isForeign, isPitcher, keepValue } from './players';
import { roundRobin, type ScheduledGame } from './schedule';
import { firstTeamIds, type FuturesSeason, type LeagueState } from './state';
import { farmLevel, farmSettings, militaryFarmTeam } from './farm';

/** KBO fixture compatibility; runtime code reads militaryFarmTeam(). */
export const SANGMU = 'sangmu';

/** A season's futures league: every club plus 상무, three-game series on the first team's game days. */
export function makeFuturesLeague(s: LeagueState): FuturesSeason | null {
  if (!rulesFor(s.year).futuresSimulated) return null;
  const level = farmLevel();
  const military = militaryFarmTeam();
  const teams = [...s.teams.map((t) => t.id).filter((id) => s.rosters[id]), ...(military ? [military] : [])];
  if (level.schedule) {
    const shape = level.schedule(teams, s.year, s.seed, s.profileAssignments?.farms);
    const schedule = profileSchedule(teams, s.year, `${s.seed}|${level.scheduleSeed}`, shape).map((game) => ({ ...game, id: game.id.replace('-', `-${level.gamePrefix}`) }));
    return { teams, schedule, next: 0, scores: [], lines: {}, training: {}, groups: level.groups?.(teams, s.profileAssignments?.farms) };
  }
  const r = rng(`${s.seed}|${level.scheduleSeed}|${s.year}`);
  for (let i = teams.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [teams[i], teams[j]] = [teams[j]!, teams[i]!];
  }
  const target = futuresGamesFor(s.year);
  const dates = [...new Set(s.schedule.map((g) => g.date))];
  const rounds = roundRobin(teams.length);
  const played: Record<TeamId, number> = Object.fromEntries(teams.map((t) => [t, 0]));
  const schedule: ScheduledGame[] = [];
  for (let i = 0; 3 * i < dates.length; i++) {
    const round = rounds[i % rounds.length]!;
    const cycle = Math.floor(i / rounds.length);
    for (let day = 0; day < 3 && 3 * i + day < dates.length; day++) {
      const date = dates[3 * i + day]!;
      round.forEach(([a, b], k) => {
        const [x, y] = [teams[a]!, teams[b]!];
        if (played[x]! >= target || played[y]! >= target) return;
        played[x]!++;
        played[y]!++;
        const home = (cycle + k) % 2 === 0;
        schedule.push({ id: `${s.year}-${level.gamePrefix}${String(schedule.length + 1).padStart(4, '0')}`, date, home: home ? x : y, away: home ? y : x });
      });
    }
  }
  return { teams, schedule, next: 0, scores: [], lines: {}, training: {} };
}

/** Who can play a futures game today for `teamId`. */
export function futuresSquad(s: LeagueState, teamId: TeamId, date?: string): PlayerId[] {
  const healthy = (id: PlayerId) => s.players[id]?.status === 'active' && !s.injuries[id] && !s.away[id] && !s.abroad?.[id] && !s.suspended?.[id] && !profileActivityBlocked(s, id);
  if (teamId === militaryFarmTeam())
    return Object.values(s.players)
      .filter((p) => p.status === 'military' && p.service.route === 'sangmu' && !s.injuries[p.id])
      .map((p) => p.id);
  const r = s.rosters[teamId]!;
  // A club not yet in the first team plays everyone it has in the futures league.
  if (!firstTeamIds(s).includes(teamId)) return [...r.active, ...r[farmLevel().rosterKey]].filter(healthy);
  // Established first-team players and foreign players sent down work out with the squad but do not
  // take futures at-bats and innings from the prospects.
  const ids = r[farmLevel().rosterKey].filter((id) => healthy(id) && (farmLevel().includeEstablished || !established(s, s.players[id]!)));
  // Registration is not a legal farm exclusion in this profile. Only cover a missing pitcher,
  // never replace normal prospects with the whole first team or fabricate another player.
  if (date && farmLevel().emergencyRegisteredPitcher && !ids.some((id) => isPitcher(s.players[id]!))) {
    const cover = emergencyFarmPitcher(s, teamId, date, futuresPreference(s));
    if (cover) ids.push(cover);
  }
  if (date && farmLevel().emergencyRegisteredBatter && ids.length < 9) {
    // First use healthy existing reserves, then registered bench bats. No new contract or
    // first-team deregistration is needed by this profile's existing farm eligibility rule.
    const reserves = r.third.filter(id => healthy(id) && !ids.includes(id));
    ids.push(...reserves.slice(0, 9 - ids.length));
    const bench = r.active.filter(id => healthy(id) && !isPitcher(s.players[id]!) && !ids.includes(id))
      .sort((a, b) => currentValue(s.players[a]!) - currentValue(s.players[b]!) || a.localeCompare(b));
    ids.push(...bench.slice(0, 9 - ids.length));
  }
  return ids;
}

/** A first-team regular: foreign, or a full season's work last year or half of one already this year. */
export function established(s: LeagueState, p: Player): boolean {
  if (isForeign(p)) return true;
  const E = farmSettings().established;
  const last = p.career.find((c) => c.year === s.year - 1 && !c.level);
  const now = s.lines[p.id];
  const work = (b?: { pa: number } | null, q?: { outs: number } | null, share = 1) => (b?.pa ?? 0) >= E.pa * share || (q?.outs ?? 0) >= E.outs * share;
  return work(last?.bat, last?.pit) || work(now?.bat, now?.pit, 0.5);
}

/** In futures games clubs give playing time to prospects: young players with room to grow move up. */
export function futuresPreference(s: LeagueState): (p: Player) => number {
  return (p) => {
    const age = ageIn(p, s.year);
    return age <= farmSettings().youthAge ? Math.max(0, futureValue(p) - currentValue(p)) * farmSettings().youthWeight : 0;
  };
}

const priority = (s: LeagueState, p: Player) => keepValue(p, s.year) + futuresPreference(s)(p);

/**
 * The AI's split below the first team: injured players rehab in the third squad; of the healthy ones,
 * the club keeps a futures squad of about 16 pitchers and 16 hitters (three catchers) by playing
 * priority, and the rest train in the third squad.
 */
export function assignSquads(s: LeagueState, teamId: TeamId) {
  const r = s.rosters[teamId]!;
  const rest = [...r[farmLevel().rosterKey], ...r.third].map((id) => s.players[id]!);
  // Injured players rehab in the third squad, and players training abroad (V0.10) count among them.
  const hurt = rest.filter((p) => s.injuries[p.id] || s.abroad?.[p.id] || s.suspended?.[p.id] || profileActivityBlocked(s, p.id));
  const healthy = rest.filter((p) => !s.injuries[p.id] && !s.abroad?.[p.id] && !s.suspended?.[p.id] && !profileActivityBlocked(s, p.id)).sort((a, b) => priority(s, b) - priority(s, a) || a.id.localeCompare(b.id));
  const pitchers = healthy.filter(isPitcher).slice(0, farmSettings().squad.pitchers);
  const catchers = healthy.filter((p) => p.position === 'C').slice(0, farmSettings().squad.catchers);
  const hitters = healthy.filter((p) => !isPitcher(p) && !catchers.includes(p)).slice(0, farmSettings().squad.hitters - catchers.length);
  const chosen = new Set([...pitchers, ...catchers, ...hitters].map((p) => p.id));
  r[farmLevel().rosterKey] = healthy.filter((p) => chosen.has(p.id)).map((p) => p.id);
  r.third = [...healthy.filter((p) => !chosen.has(p.id)), ...hurt].map((p) => p.id);
}
