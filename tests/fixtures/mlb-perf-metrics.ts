import { createHash } from 'node:crypto';

export const PERF_SAVE_TIMESTAMP = '2026-11-07T00:00:00.000Z';
export const digest = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex');

/** Sort object keys only. Array order and every JSON-representable state/save value remain intact. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map(key => [key, canonical(record[key])]));
  }
  return value;
}
export const canonicalJsonHash = (json: string): string => digest(JSON.stringify(canonical(JSON.parse(json))));

function ordered(values: readonly number[]): number[] {
  if (!values.length || values.some(value => !Number.isFinite(value) || value < 0)) throw new Error('Invalid timing observations');
  return [...values].sort((a, b) => a - b);
}
export function median(values: readonly number[]): number {
  const xs = ordered(values), middle = Math.floor(xs.length / 2);
  return xs.length % 2 ? xs[middle]! : (xs[middle - 1]! + xs[middle]!) / 2;
}
/** Nearest-rank p95 is declared before measurement; no discarded outliers. */
export function timingDistribution(values: readonly number[]) {
  const xs = ordered(values);
  return { count: xs.length, medianMs: median(xs), p95Ms: xs[Math.ceil(xs.length * 0.95) - 1]!, maxMs: xs.at(-1)! };
}

export interface PerfCursor {
  next: number;
  farmNext: number;
  exhibitionNext: number;
  calendarDate: string | null;
  closedThrough: string | null;
}
export interface DailyObservation {
  sequence: number;
  phase: 'exhibition' | 'regular';
  targetDate: string;
  before: PerfCursor;
  after: PerfCursor;
  elapsedMs: number;
  regularGames: number;
  farmGames: number;
  exhibitionGames: number;
}

/** Same dated public actions in each repetition, including any idle dates handled inside them. */
export function summarizeDaily(repetitions: readonly (readonly DailyObservation[])[]) {
  if (repetitions.length !== 3) throw new Error('Exactly three daily repetitions are required');
  const regular = repetitions.map(rows => rows.filter(row => row.phase === 'regular'));
  if (!regular[0]!.length || regular.some(rows => rows.length !== regular[0]!.length)) throw new Error('Daily repetitions cover different dates');
  const identity = ({ elapsedMs: _elapsed, ...row }: DailyObservation) => JSON.stringify(row);
  const dates = regular[0]!.map((row, index) => {
    const observations = regular.map(rows => rows[index]!);
    if (observations.some(other => identity(other) !== identity(row))) throw new Error(`Daily action differs across repetitions: ${row.targetDate}`);
    const milliseconds = observations.map(other => other.elapsedMs);
    return { targetDate: row.targetDate, sequence: row.sequence, before: row.before, after: row.after,
      regularGames: row.regularGames, farmGames: row.farmGames, milliseconds, medianMs: median(milliseconds) };
  });
  if (new Set(dates.map(row => row.targetDate)).size !== dates.length) throw new Error('A regular date has multiple unmatched daily actions');
  const runs = regular.map((rows, index) => {
    const distribution = timingDistribution(rows.map(row => row.elapsedMs));
    return { repetition: index + 1, ...distribution,
      worstActions: rows.filter(row => row.elapsedMs === distribution.maxMs).map(row => ({ targetDate: row.targetDate, sequence: row.sequence, elapsedMs: row.elapsedMs, regularGames: row.regularGames, farmGames: row.farmGames, before: row.before, after: row.after })) };
  });
  return { runs, pooled: timingDistribution(regular.flatMap(rows => rows.map(row => row.elapsedMs))),
    medianWorstMs: median(runs.map(row => row.maxMs)), maxDateMedianMs: Math.max(...dates.map(row => row.medianMs)), dates,
    exhibition: repetitions.map((rows, index) => ({ repetition: index + 1, ...(rows.some(row => row.phase === 'exhibition') ? timingDistribution(rows.filter(row => row.phase === 'exhibition').map(row => row.elapsedMs)) : { count: 0 }) })) };
}
