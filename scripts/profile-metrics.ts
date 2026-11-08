import { emptyBat, emptyPit, addInto, orgPlayers, registeredIds, type LeagueState } from '../src/league/state';
import { isPitcher, isForeign, currentValue } from '../src/league/players';
import { salaryIn } from '../src/league/contracts';
import { obp, slg, era } from '../src/league/stats';

export interface ProfileTotals {
  bat: ReturnType<typeof emptyBat>;
  pit: ReturnType<typeof emptyPit>;
  pitcherBat: ReturnType<typeof emptyBat>;
  games: number;
  ties: number;
  extra: number;
}
export function profileRates(t: ProfileTotals): Record<string, number | null> {
  const b = t.bat, tg = t.games * 2;
  return { AVG: b.ab ? b.h / b.ab : null, OBP: obp(b), SLG: slg(b), ERA: era(t.pit),
    'R/G': tg ? b.r / tg : null, 'HR/G': tg ? b.hr / tg : null,
    'K%': b.pa ? b.k * 100 / b.pa : null, 'BB%': b.pa ? b.bb * 100 / b.pa : null,
    'tie%': t.games ? t.ties * 100 / t.games : null, 'extra%': t.games ? t.extra * 100 / t.games : null,
    pitcherAVG: t.pitcherBat.ab ? t.pitcherBat.h / t.pitcherBat.ab : null };
}
export function combineProfileTotals(rows: readonly ProfileTotals[]): ProfileTotals {
  const total = { bat: emptyBat(), pit: emptyPit(), pitcherBat: emptyBat(), games: 0, ties: 0, extra: 0 };
  for (const row of rows) {
    addInto(total.bat, row.bat); addInto(total.pit, row.pit); addInto(total.pitcherBat, row.pitcherBat);
    total.games += row.games; total.ties += row.ties; total.extra += row.extra;
  }
  return total;
}
const distribution = (numbers: number[]) => {
  const a = [...numbers].sort((a, b) => a - b), n = a.length;
  return { count: n, mean: n ? a.reduce((sum, x) => sum + x, 0) / n : null,
    minimum: a[0] ?? null, p10: a[Math.floor(n * .1)] ?? null,
    median: n ? (a[Math.floor((n - 1) / 2)]! + a[Math.floor(n / 2)]!) / 2 : null,
    p90: a[Math.min(n - 1, Math.floor(n * .9))] ?? null, maximum: a.at(-1) ?? null };
};
export function collectProfileMetrics(s: LeagueState, extra: number) {
  const totals: ProfileTotals = { bat: emptyBat(), pit: emptyPit(), pitcherBat: emptyBat(),
    games: s.scores.length, ties: s.scores.filter(g => g.hs === g.as).length, extra };
  for (const [id, line] of Object.entries(s.lines)) {
    if (line.bat) {
      addInto(totals.bat, line.bat);
      if (s.players[id] && isPitcher(s.players[id]!) && !s.players[id]!.twoWay) addInto(totals.pitcherBat, line.bat);
    }
    if (line.pit) addInto(totals.pit, line.pit);
  }
  const clubs = s.teams.filter(t => s.year >= (t.firstTeamFrom ?? Infinity));
  const payroll = clubs.map(team => {
    const players = orgPlayers(s, team.id).filter(p => p.status === 'active');
    const ids = new Set(s.league === 'mlb' ? s.majorRoster!.reserve[team.id] : registeredIds(s, team.id));
    const registered = players.filter(p => ids.has(p.id));
    const domestic = registered.filter(p => !isForeign(p));
    const active = new Set(s.rosters[team.id]!.active);
    const salary = (p: typeof players[number]) => salaryIn(p, s.year);
    return { club: team.id, all: players.reduce((sum, p) => sum + salary(p), 0),
      registered: registered.reduce((sum, p) => sum + salary(p), 0),
      domesticSalaries: domestic.map(salary), activeSalaries: registered.filter(p => active.has(p.id)).map(salary) };
  });
  const players = clubs.flatMap(t => orgPlayers(s, t.id)).filter(p => p.status === 'active');
  return { year: s.year, totals, rates: profileRates(totals), farmGames: s.futures?.scores.length ?? 0,
    payroll: { clubs: payroll, clubDistribution: distribution(payroll.map(t => t.registered)),
      domesticRegistered: distribution(payroll.flatMap(t => t.domesticSalaries)),
      active: distribution(payroll.flatMap(t => t.activeSalaries)) },
    ability: distribution(players.map(currentValue)), champion: null as string | null };
}
export type ProfileAnnual = ReturnType<typeof collectProfileMetrics>;

/** Only the six tolerances specified by the roadmap are pass/fail limits. Other observed
 * rates remain in the report; they do not receive an invented tolerance. */
export function assessProfileRates(actual: Record<string, number | null>, target: Record<string, number>) {
  const absolute: Record<string, number> = { AVG: .005, 'K%': 1, 'BB%': .7 };
  const relative: Record<string, number> = { 'R/G': .03, ERA: .03, 'HR/G': .05 };
  return Object.entries(target).map(([metric, expected]) => {
    const measured = actual[metric] ?? null;
    const tolerance = absolute[metric] ?? (relative[metric] === undefined ? null : expected * relative[metric]!);
    return { metric, expected, measured, tolerance,
      passed: tolerance === null ? null : measured !== null && Math.abs(measured - expected) <= tolerance };
  });
}
