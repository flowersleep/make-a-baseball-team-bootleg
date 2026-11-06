/** A profile supplies the complete pairing matrix; the scheduler does not infer another league's rules. */
export interface ScheduleLeague {
  id: string;
  divisions: string[][];
}

export interface ScheduleRequest {
  teamIds: string[];
  year: number;
  seed: string;
  seasonGames?: number;
  sides?: number[];
  pairs?: (a: string, b: string) => number;
}

export interface ScheduleCalendar {
  opening: string; // MM-DD, repeated in the requested year
  offWeekdays: number[]; // UTC, 0 = Sunday
  breaks: { from: string; through: string }[]; // MM-DD, inclusive
}

export interface LeagueSchedule {
  games: number;
  leagues: ScheduleLeague[];
  opponents: { kind: 'legacy' } | { kind: 'matrix'; counts: number[][]; calendar: ScheduleCalendar };
  interleague: { kind: 'mixed' } | { kind: 'window'; from: string; through: string };
}

export type SchedulePlan = (request: ScheduleRequest) => LeagueSchedule;

export function validateSchedule(shape: LeagueSchedule, ids: string[]): void {
  const listed = shape.leagues.flatMap((l) => l.divisions.flat());
  if (new Set(ids).size !== ids.length || new Set(listed).size !== ids.length || listed.length !== ids.length || ids.some((id) => !listed.includes(id))) throw new Error('Schedule leagues must list each club exactly once');
  if (new Set(shape.leagues.map((l) => l.id)).size !== shape.leagues.length || shape.leagues.some((l) => !l.id || !l.divisions.length || l.divisions.some((d) => !d.length))) throw new Error('Invalid schedule leagues or divisions');
  if (!Number.isInteger(shape.games) || shape.games <= 0) throw new Error('Invalid season game count');
  if (shape.opponents.kind === 'legacy') return;
  const { counts, calendar } = shape.opponents;
  if (counts.length !== ids.length || counts.some((row) => row.length !== ids.length)) throw new Error('Schedule matrix size does not match clubs');
  counts.forEach((row, a) => {
    if (row.some((n, b) => !Number.isInteger(n) || n < 0 || (a === b && n !== 0) || counts[b]![a] !== n) || row.reduce((sum, n) => sum + n, 0) !== shape.games) throw new Error('Schedule matrix must be symmetric with the requested games per club');
  });
  const monthDay = (value: string) => /^\d{2}-\d{2}$/.test(value) && new Date(`2000-${value}T00:00:00Z`).toISOString().slice(5, 10) === value;
  if (!monthDay(calendar.opening) || calendar.offWeekdays.length >= 7 || calendar.offWeekdays.some((x) => !Number.isInteger(x) || x < 0 || x > 6) || calendar.breaks.some((b) => !monthDay(b.from) || !monthDay(b.through) || b.from > b.through)) throw new Error('Invalid schedule calendar');
  if (shape.interleague.kind === 'window' && (!monthDay(shape.interleague.from) || !monthDay(shape.interleague.through) || shape.interleague.from > shape.interleague.through)) throw new Error('Invalid interleague window');
}
