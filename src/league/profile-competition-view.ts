/** Read-only projections. Never rank again, draw a random number, or write into a save here. */
import labels from '../i18n/profiles/competition.json';
import { nameLocale, type Locale } from '../i18n';
import { leagueProfile, scheduleShapes } from '../rules/profile';
import type { LeagueSchedule } from '../rules/schedule';
import type { ProfilePostseason } from '../rules/postseason';
import type { StandingRow } from './standings';
import { firstTeamIds, type LeagueState } from './state';

export function competitionText(key: keyof typeof labels, values: Record<string, string | number> = {}, locale: Locale = 'ko'): string {
  return labels[key][nameLocale(locale)].replace(/\{(\w+)\}/g, (token, name: string) => String(values[name] ?? token));
}

export function competitionLeagueLabel(id: string, index: number, locale: Locale = 'ko'): string {
  return id === 'central' || id === 'pacific' ? competitionText(id, {}, locale) : competitionText('league', { number: index + 1 }, locale);
}

export function profileCompetitionSchedule(s: LeagueState): LeagueSchedule | null {
  const profile = leagueProfile();
  if (profile.postseason.style === 'legacy') return null;
  const teamIds = firstTeamIds(s), founding = profile.founding;
  const sides = founding ? teamIds.map((id) => founding.leagues.indexOf(s.profileAssignments?.leagues[id] ?? founding.baseLeagues[id]!)) : undefined;
  return scheduleShapes().plan({ teamIds, year: s.year, seed: s.seed, ...(sides ? { sides } : {}), ...(s.profileAssignments ? { assignments: s.profileAssignments } : {}) });
}

export interface CompetitionTable<T extends StandingRow> {
  id: string;
  leagueId: string;
  title: string;
  rows: T[];
  cut: number;
}

/** Filtering preserves the engine's complete tie-break order, including saved deterministic draws. */
export function competitionTables<T extends StandingRow>(rows: readonly T[], schedule: LeagueSchedule,
  format: ProfilePostseason, locale: Locale = 'ko'): CompetitionTable<T>[] {
  const table = (ids: readonly string[]) => {
    const selected = rows.filter((row) => ids.includes(row.teamId)), top = selected[0];
    return selected.map((row, index) => ({ ...row, rank: index + 1, gb: top ? (top.w - row.w + row.l - top.l) / 2 : 0 }));
  };
  return schedule.leagues.flatMap((league, index) => {
    const name = competitionLeagueLabel(league.id, index, locale);
    if (format.style !== 'legacy' && format.leagueChampionsOnly) return [{ id: league.id, leagueId: league.id, title: name, rows: table(league.divisions.flat()), cut: 1 }];
    if (format.style !== 'mlb12') return [{ id: league.id, leagueId: league.id, title: name, rows: table(league.divisions.flat()), cut: 3 }];
    const divisions = league.divisions.map((ids, n) => ({ id: `${league.id}-${n}`, leagueId: league.id,
      title: competitionText('division', { league: name, number: n + 1 }, locale), rows: table(ids), cut: 1 }));
    const leaders = new Set(divisions.map((division) => division.rows[0]?.teamId));
    return [...divisions, { id: `${league.id}-wildcard`, leagueId: league.id,
      title: competitionText('wildcardTable', { league: name }, locale),
      rows: table(league.divisions.flat().filter((id) => !leaders.has(id))), cut: 6 - league.divisions.length }];
  });
}
