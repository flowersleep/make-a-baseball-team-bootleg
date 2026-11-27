/* The real past (the user's request): the seasons before a game's first season take the real league's records —
   each club's wins, losses, ties and rank, and the champion — for the club the game's fictional club stands for.
   Names stay the game's own (fictional in the Steam build); only the numbers come from the real league.

   Applied once, as the league is made: every real season before the game's start year, so a game that starts in the
   past (a scenario, a return to an earlier year) has only the history up to that year. A season the game played to
   make the league (its warm-up years) keeps everything the simulation reads from it (its table, bracket and
   champion: draft orders and the profiles' postseason evidence) and carries the real table and champion beside it
   for the screens (`realTable`, `realChampion`; `shownTable`/`shownChampion`); an earlier season is added as a
   record only (`recordOnly`: the real table and champion, no player lines, no totals).
   Data and sources: content/history/real-history.json, docs/REAL-HISTORY.md. Club content gate (C8): with the
   content off the league is the original's, history included. */
import data from '../content/history/real-history.json';
import { clubContentEnabled } from '../content/flags';
import type { StandingRow } from './standings';
import { emptyBat, emptyPit, type LeagueSide, type LeagueState, type SeasonSummary } from './state';

type Row = [id: string, w: number, l: number, t: number, rank: number, side?: string];
interface RealSeason { y: number; rows: Row[]; c: string | null; r: string | null }
const DATA = data as unknown as Record<'kbo' | 'npb' | 'mlb', RealSeason[]>;

export const realSeasons = (league: 'kbo' | 'npb' | 'mlb'): readonly RealSeason[] => DATA[league];

const pct = (w: number, l: number) => (w + l ? w / (w + l) : 0);

/** One real season as the game's table: the clubs the league has, ranked as the real league ranked them (one
    table: by the real order for a single league, by winning percentage across a two-league one). */
export function realTable(s: LeagueState, season: RealSeason, before?: readonly StandingRow[]): StandingRow[] {
  const here = new Set(s.teams.map((t) => t.id));
  const rows = season.rows.filter((r) => here.has(r[0]));
  const single = rows.every((r) => r[5] === undefined);
  const ordered = single ? [...rows].sort((a, b) => a[4] - b[4]) : [...rows].sort((a, b) => pct(b[1], b[2]) - pct(a[1], a[2]) || b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const top = ordered[0];
  return ordered.map((r, i) => {
    const old = before?.find((x) => x.teamId === r[0]);
    return {
      teamId: r[0], w: r[1], l: r[2], t: r[3], pct: Math.round(pct(r[1], r[2]) * 1000) / 1000,
      gb: top ? Math.max(0, ((top[1] - top[2]) - (r[1] - r[2])) / 2) : 0,
      rs: old?.rs ?? 0, ra: old?.ra ?? 0, rank: single ? r[4] : i + 1,
    };
  });
}

/** Writes the real seasons before the game's first season into its history (once, at creation). */
export function applyRealHistory(s: LeagueState): void {
  if (!clubContentEnabled()) return;
  const league = (s.league ?? 'kbo') as 'kbo' | 'npb' | 'mlb';
  const seasons = DATA[league];
  if (!seasons) return;
  const start = s.year;
  const sides = [...s.history].reverse().find((h) => h.leagues)?.leagues;
  const here = new Set(s.teams.map((t) => t.id));
  for (const season of seasons) {
    if (season.y >= start) break;
    const table = realTable(s, season, s.history.find((h) => h.year === season.y)?.table);
    if (!table.length) continue;
    const champion = season.c && here.has(season.c) ? season.c : null;
    const runnerUp = season.r && here.has(season.r) ? season.r : null;
    const old = s.history.find((h) => h.year === season.y);
    if (old) {
      old.realTable = table;
      old.realChampion = champion;
      old.realRunnerUp = runnerUp;
      old.real = true;
      continue;
    }
    const row: SeasonSummary = {
      year: season.y, table, series: [], champion, realRunnerUp: runnerUp,
      totals: { bat: emptyBat(), pit: emptyPit(), games: 0 }, real: true, recordOnly: true,
      ...(sides ? { leagues: Object.fromEntries(table.map((r) => [r.teamId, sides[r.teamId]]).filter(([, v]) => v)) as Record<string, LeagueSide> } : {}),
    };
    s.history.push(row);
  }
  s.history.sort((a, b) => a.year - b.year);
}

/** A season that has only the real record (no player lines or league totals). */
export const recordOnly = (h: SeasonSummary) => !!h.recordOnly;
/** The table and champion the screens show: the real league's where the game has them. */
export const shownTable = (h: SeasonSummary): StandingRow[] => h.realTable ?? h.table;
export const shownChampion = (h: SeasonSummary): string | null => (h.realTable ? h.realChampion ?? null : h.champion);
/** The final series of a real season, from the record (the game's bracket is not the real one). */
export function realFinal(h: SeasonSummary, teamId: string): 'won' | 'lost' | null {
  if (!h.real) return null;
  const champion = shownChampion(h);
  return champion === teamId ? 'won' : h.realRunnerUp === teamId ? 'lost' : null;
}
