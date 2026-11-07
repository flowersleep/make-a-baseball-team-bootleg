/* 2.0.78 (club-content C2a, the user's request): more Savant pages from what the season lines and careers already
   hold — batted-ball profile, expected against actual by season, release and extension with perceived velocity,
   each pitch's velocity spread, the last ten games, and the league's leaderboards (content/savant/views.ts lists
   them as `free`).

   Display only: everything is read from the lines, careers and tracking that exist; no random number is drawn and
   nothing is stored, so the plays and the saves do not move. */
import type { BatTotals, Player } from '../model/types';
import { battedRates } from './battedball';
import { averageVelocity } from './pitches';
import { isPitcher } from './players';
import { BAT_METRICS, PIT_METRICS, teamGames, xwobaOf, type PercentileKey } from './savant';
import type { LeagueState } from './state';
import { woba } from './stats';
import { trackingOf } from './tracking';

/** Ground balls, line drives, fly balls and pop-ups, and pull / centre / opposite field, in percent of balls in
    play, with the league's regulars' average beside each. */
export interface BattedProfile {
  n: number;
  kinds: { key: 'gb' | 'ld' | 'fb' | 'pu'; pct: number; league: number }[];
  dirs: { key: 'pull' | 'cent' | 'oppo'; pct: number; league: number }[];
}

export function battedProfileOf(s: LeagueState, id: string, pitcher: boolean): BattedProfile | null {
  const line = s.lines[id];
  const mine = battedRates(pitcher ? line?.pit?.bip : line?.bat?.bip);
  if (!mine) return null;
  const games = teamGames(s);
  const sum = { gb: 0, ld: 0, fb: 0, pu: 0, pull: 0, cent: 0, oppo: 0, k: 0 };
  for (const [pid, l] of Object.entries(s.lines)) {
    const p = s.players[pid];
    if (!p) continue;
    const r = pitcher ? (l.pit && l.pit.outs >= games * 2 ? battedRates(l.pit.bip) : null) : l.bat && !isPitcher(p) && l.bat.pa >= games * 2 ? battedRates(l.bat.bip) : null;
    if (!r) continue;
    for (const k of ['gb', 'ld', 'fb', 'pu', 'pull', 'cent', 'oppo'] as const) sum[k] += r[k];
    sum.k++;
  }
  const lg = (k: keyof typeof sum) => (sum.k ? Math.round((sum[k] / sum.k) * 10) / 10 : 0);
  return {
    n: mine.n,
    kinds: (['gb', 'ld', 'fb', 'pu'] as const).map((key) => ({ key, pct: mine[key], league: lg(key) })),
    dirs: (['pull', 'cent', 'oppo'] as const).map((key) => ({ key, pct: mine[key], league: lg(key) })),
  };
}

/** A hitter's wOBA and expected wOBA by season (careers, then this season), oldest first. */
export interface ExpectedRow {
  year: number;
  current: boolean;
  woba: number;
  xwoba: number;
  pa: number;
}

export function expectedBySeason(s: LeagueState, p: Player): ExpectedRow[] {
  const out: ExpectedRow[] = [];
  const add = (year: number, b: BatTotals | null | undefined, current: boolean) => {
    if (!b || b.pa < 30) return;
    const x = xwobaOf(b);
    if (x == null) return;
    out.push({ year, current, woba: Math.round(woba(b) * 1000) / 1000, xwoba: Math.round(x * 1000) / 1000, pa: b.pa });
  };
  for (const r of p.career ?? []) if (r.year !== s.year) add(r.year, r.bat, false);
  add(s.year, s.lines[p.id]?.bat, true);
  return out.slice(-8);
}

/** Release height, extension and arm angle, the average velocity and how fast it plays from his extension
    (a game assumption: each metre beyond the league's average extension reads as about 9 km/h). */
export interface ReleaseCard {
  release: number;
  extension: number;
  angle: number;
  velo: number;
  perceived: number;
  league: { release: number; extension: number };
}

export const PERCEIVED_PER_METRE = 9;

export function releaseOf(s: LeagueState, p: Player): ReleaseCard | null {
  const t = trackingOf(p);
  if (!t) return null;
  // The same average velocity the percentile bars show (pitches.ts), so the two cards agree.
  const avg = averageVelocity(p);
  if (avg == null) return null;
  const velo = Math.round(avg);
  let rel = 0,
    ext = 0,
    n = 0;
  for (const pid of Object.keys(s.lines)) {
    const q = s.players[pid];
    if (!q || !s.lines[pid]?.pit) continue;
    const u = trackingOf(q);
    if (!u) continue;
    rel += u.release;
    ext += u.extension;
    n++;
  }
  const league = { release: n ? Math.round((rel / n) * 100) / 100 : t.release, extension: n ? Math.round((ext / n) * 100) / 100 : t.extension };
  return { release: t.release, extension: t.extension, angle: t.angle, velo, perceived: Math.round((velo + (t.extension - league.extension) * PERCEIVED_PER_METRE) * 10) / 10, league };
}

/** Each pitch's velocity as a spread around its average (the fastball tighter): drawn, not thrown — a normal curve
    with a spread by pitch kind, so the same pitcher always shows the same shape. */
export interface VeloCurve {
  type: string;
  mean: number;
  sd: number;
  usage: number;
}

export function veloCurvesOf(p: Player): VeloCurve[] {
  const t = trackingOf(p);
  if (!t) return [];
  return t.pitches
    .map((x) => ({ type: x.type === 'FB' ? '4SFB' : x.type, mean: x.velocity, sd: x.type === 'FB' || x.type === '2SFB' || x.type === 'SNK' || x.type === 'CUT' ? 1.6 : x.type === 'KN' || x.type === 'PLM' ? 3 : 2.2, usage: x.usage }))
    .sort((a, b) => b.mean - a.mean);
}

/** The last ten games: each game's wOBA and the running wOBA over them. */
export function lastGames(s: LeagueState, id: string): { date: string; woba: number | null; running: number }[] {
  const rows = (s.lines[id]?.last ?? []).filter((g) => g.bat);
  const out: { date: string; woba: number | null; running: number }[] = [];
  const W = { bb: 0.69, single: 0.89, double: 1.27, triple: 1.62, hr: 2.1 };
  let num = 0,
    den = 0;
  for (const g of rows) {
    const [, ab, h, d, t, hr, , , bb] = g.bat!;
    const v = W.bb * bb + W.single * (h - d - t - hr) + W.double * d + W.triple * t + W.hr * hr;
    const dd = ab + bb;
    num += v;
    den += dd;
    out.push({ date: g.date, woba: dd ? Math.round((v / dd) * 1000) / 1000 : null, running: den ? Math.round((num / den) * 1000) / 1000 : 0 });
  }
  return out;
}

/** A leaderboard: the regulars ranked on one measure (the percentile measures), best first. */
export interface LeaderRow {
  id: string;
  teamId: string | null;
  value: number;
  shown: string;
  rank: number;
}

export function leaderboard(s: LeagueState, key: PercentileKey, pitcher: boolean): LeaderRow[] {
  const games = teamGames(s);
  const rows: { id: string; teamId: string | null; v: number; shown: string }[] = [];
  if (pitcher) {
    const m = PIT_METRICS.find((x) => x.key === key);
    if (!m) return [];
    for (const [pid, l] of Object.entries(s.lines)) {
      const p = s.players[pid];
      if (!p || !l.pit || l.pit.outs < games * 2) continue;
      const v = m.of({ p, q: l.pit });
      if (v != null) rows.push({ id: pid, teamId: l.teamId ?? p.teamId ?? null, v: m.low ? -v : v, shown: m.fmt(v) });
    }
  } else {
    const m = BAT_METRICS.find((x) => x.key === key);
    if (!m) return [];
    for (const [pid, l] of Object.entries(s.lines)) {
      const p = s.players[pid];
      if (!p || !l.bat || isPitcher(p) || l.bat.pa < games * 2) continue;
      const v = m.of({ p, b: l.bat });
      if (v != null) rows.push({ id: pid, teamId: l.teamId ?? p.teamId ?? null, v: m.low ? -v : v, shown: m.fmt(v) });
    }
  }
  rows.sort((a, b) => b.v - a.v || (a.id < b.id ? -1 : 1));
  return rows.map((r, i) => ({ id: r.id, teamId: r.teamId, value: r.v, shown: r.shown, rank: i + 1 }));
}

/** The measures a leaderboard can sort on (the same as the percentile bars). */
export const leaderKeys = (pitcher: boolean): PercentileKey[] => (pitcher ? PIT_METRICS : BAT_METRICS).map((m) => m.key);
