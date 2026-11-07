import { rng } from '../draftroom';
import type { LeagueSchedule, ScheduleCalendar } from '../rules/schedule';
import { validateSchedule } from '../rules/schedule';
import type { ScheduledGame } from './schedule';

/** Orient odd pair counts along Euler circuits (dummy edges join odd-degree clubs). This gives every pair
 * floor/ceil home balance and every club exactly half, or one extra home/away game in an odd-length season. */
export function homeCounts(counts: number[][]): number[][] {
  const n = counts.length, dummy = n;
  const homes = counts.map((row) => row.map((x) => Math.floor(x / 2)));
  const edges: { a: number; b: number; used: boolean }[] = [];
  const adj: number[][] = Array.from({ length: n + 1 }, () => []);
  const add = (a: number, b: number) => { adj[a]!.push(edges.length); adj[b]!.push(edges.length); edges.push({ a, b, used: false }); };
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (counts[a]![b]! % 2) add(a, b);
  for (let a = 0; a < n; a++) if (adj[a]!.length % 2) add(a, dummy);
  for (let start = 0; start <= n; start++) {
    const stack = [start];
    while (stack.length) {
      const a = stack.at(-1)!;
      const index = adj[a]!.pop();
      if (index === undefined) { stack.pop(); continue; }
      const edge = edges[index]!;
      if (edge.used) continue;
      edge.used = true;
      const b = edge.a === a ? edge.b : edge.a;
      if (a < n && b < n) homes[a]![b]!++;
      stack.push(b);
    }
  }
  return homes;
}

const dateAt = (year: number, md: string) => new Date(`${year}-${md}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const playable = (day: Date, calendar: ScheduleCalendar) => !calendar.offWeekdays.includes(day.getUTCDay()) && !calendar.breaks.some((b) => iso(day).slice(5) >= b.from && iso(day).slice(5) <= b.through);

/** Reassign whole game-day groups without changing pairings, IDs, order, or random draws.
 * For N occupied days and M available dates, M >= N makes the rounded index map strictly
 * increasing. Check that invariant for every invocation, rather than relying on particular seeds. */
export function spreadScheduleDates<T extends { date: string }>(games: readonly T[], year: number, calendar: ScheduleCalendar): T[] {
  const opening = `${year}-${calendar.opening}`, closing = `${year}-${calendar.closing}`;
  const valid = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
  if (!Number.isSafeInteger(year) || !valid(opening) || !valid(closing) || opening > closing) throw new Error('Spread schedule requires valid dated endpoints');
  const dates: string[] = [];
  for (let index = 0; index < games.length; index++) {
    const date = games[index]!.date;
    if (!valid(date) || date < opening || date > closing || (index > 0 && date < games[index - 1]!.date)) throw new Error('Spread schedule requires ordered game dates inside its window');
    if (date !== dates.at(-1)) dates.push(date);
  }
  const available: string[] = [];
  for (const day = dateAt(year, calendar.opening); iso(day) <= closing; day.setUTCDate(day.getUTCDate() + 1)) if (playable(day, calendar)) available.push(iso(day));
  if (!dates.length || dates.length > available.length) throw new Error('Spread schedule has more game days than available dates');
  if (available[0] !== opening || available.at(-1) !== closing || (dates.length === 1 && available.length > 1)) throw new Error('Spread schedule cannot represent both endpoints');
  const mapped = dates.map((_, index) => available[dates.length === 1 ? 0 : Math.round(index * (available.length - 1) / (dates.length - 1))]!);
  if (mapped.some((date, index) => index > 0 && date <= mapped[index - 1]!)) throw new Error('Spread schedule dates must increase strictly');
  const byDate = new Map(dates.map((date, index) => [date, mapped[index]!]));
  return games.map(game => ({ ...game, date: byDate.get(game.date)! }));
}

/** Explicit profile pairing/calendar path. KBO continues to use its untouched series scheduler. */
export function profileSchedule(ids: string[], year: number, seed: string, shape: LeagueSchedule): ScheduledGame[] {
  validateSchedule(shape, ids);
  if (shape.opponents.kind === 'fixtures') {
    // Preserve the official source order within the same date, including two games for one club.
    return shape.opponents.fixtures.map((game) => {
      const date = `${year}-${game.monthDay}`;
      const day = new Date(`${date}T00:00:00Z`);
      if (!Number.isFinite(day.valueOf()) || day.toISOString().slice(0, 10) !== date) throw new Error('Fixture date is invalid in the requested year');
      return { id: `${year}-${game.id}`, date, home: game.home, away: game.away,
        ...(game.regulationInnings === undefined ? {} : { regulationInnings: game.regulationInnings }),
        ...(game.gameNumber === undefined ? {} : { gameNumber: game.gameNumber }) };
    }).sort((a, b) => a.date.localeCompare(b.date));
  }
  if (shape.opponents.kind !== 'matrix') throw new Error('A profile schedule needs a pairing matrix');
  const { counts, calendar } = shape.opponents;
  const homes = homeCounts(counts);
  const side = new Map(shape.leagues.flatMap((l) => l.divisions.flat().map((id) => [id, l.id] as const)));
  const random = rng(`${seed}|profile-schedule|${year}`);
  const build = () => {
    const left = counts.map((row) => [...row]);
    const remaining = left.map((row) => row.reduce((sum, n) => sum + n, 0));
    const out: { a: number; b: number; date: string }[] = [];
    const day = dateAt(year, calendar.opening);
    for (let guard = 0; remaining.some((x) => x > 0); guard++, day.setUTCDate(day.getUTCDate() + 1)) {
      if (guard > 365 || day.getUTCFullYear() !== year || (calendar.closing !== undefined && iso(day).slice(5) > calendar.closing)) throw new Error('Profile schedule does not fit its calendar');
      if (!playable(day, calendar)) continue;
      const md = iso(day).slice(5);
      const window = shape.interleague.kind === 'window' ? shape.interleague : undefined;
      const crossDay = !!window && md >= window.from && md <= window.through;
      const order = ids.map((_, a) => ({ a, tie: random() })).sort((a, b) => remaining[b.a]! - remaining[a.a]! || a.tie - b.tie);
      const busy = new Set<number>();
      for (const { a } of order) {
        if (busy.has(a)) continue;
        const opponents = order.filter(({ a: b }) => b !== a && !busy.has(b) && left[a]![b]! > 0 && (!window || (side.get(ids[a]!) !== side.get(ids[b]!)) === crossDay));
        opponents.sort((x, y) => remaining[y.a]! - remaining[x.a]! || left[a]![y.a]! - left[a]![x.a]! || x.tie - y.tie);
        const b = opponents[0]?.a;
        if (b === undefined) continue;
        busy.add(a).add(b);
        left[a]![b]!--; left[b]![a]!--; remaining[a]!--; remaining[b]!--;
        out.push({ a: Math.min(a, b), b: Math.max(a, b), date: iso(day) });
      }
      if (window && md >= window.through && left.some((row, a) => row.some((n, b) => n > 0 && side.get(ids[a]!) !== side.get(ids[b]!)))) throw new Error('Interleague games do not fit the profile window');
    }
    return out;
  };
  let best: ReturnType<typeof build> | undefined;
  for (let attempt = 0; attempt < 8; attempt++) {
    try { const next = build(); if (!best || next.at(-1)!.date < best.at(-1)!.date) best = next; } catch (error) { if (attempt === 7 && !best) throw error; }
  }
  const dated = calendar.distribution === 'spread-over-window' ? spreadScheduleDates(best!, year, calendar) : best!;
  const played = counts.map((row) => row.map(() => 0));
  return dated.map(({ a, b, date }, i) => {
    // Spread each pair's home games across its meetings, preserving the exact Euler quotas.
    const k = played[a]![b]!++;
    const aHome = Math.floor((k + 1) * homes[a]![b]! / counts[a]![b]!) > Math.floor(k * homes[a]![b]! / counts[a]![b]!);
    return { id: `${year}-${String(i + 1).padStart(4, '0')}`, date, home: ids[aHome ? a : b]!, away: ids[aHome ? b : a]! };
  });
}
