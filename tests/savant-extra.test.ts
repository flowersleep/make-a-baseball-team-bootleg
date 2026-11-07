/* 2.0.78 (club-content C2a): the extra Savant pages read what the game keeps and draw nothing new. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createLeague } from '../src/league/history';
import { isPitcher } from '../src/league/players';
import { battedProfileOf, expectedBySeason, lastGames, leaderboard, leaderKeys, releaseOf, veloCurvesOf, PERCEIVED_PER_METRE } from '../src/league/savant-extra';
import { playDay } from '../src/league/season';
import type { LeagueState } from '../src/league/state';
import { SAVANT_VIEWS } from '../src/content/savant/views';

describe('extra Savant pages', () => {
  let s: LeagueState, batter: string, pitcher: string;
  beforeAll(() => {
    s = createLeague('savant-extra');
    for (let d = 0; d < 30; d++) playDay(s);
    batter = Object.entries(s.lines).filter(([id, l]) => l.bat && !isPitcher(s.players[id]!)).sort((a, b) => b[1].bat!.pa - a[1].bat!.pa)[0]![0];
    pitcher = Object.entries(s.lines).filter(([, l]) => l.pit).sort((a, b) => b[1].pit!.outs - a[1].pit!.outs)[0]![0];
  }, 300_000);

  it('profiles batted balls in shares that add up, with the league beside them', () => {
    const b = battedProfileOf(s, batter, false)!;
    expect(b.n).toBeGreaterThan(10);
    expect(b.kinds.reduce((t, k) => t + k.pct, 0)).toBeGreaterThan(98);
    expect(b.dirs.reduce((t, k) => t + k.pct, 0)).toBeGreaterThan(98);
    for (const k of [...b.kinds, ...b.dirs]) expect(k.league).toBeGreaterThan(0);
    expect(battedProfileOf(s, pitcher, true)).not.toBeNull();
  });

  it('shows expected against actual, release and extension, velocity spreads and the last games', () => {
    const e = expectedBySeason(s, s.players[batter]!);
    expect(e.at(-1)?.current).toBe(true);
    expect(e.at(-1)!.xwoba).toBeGreaterThan(0.1);
    const r = releaseOf(s, s.players[pitcher]!)!;
    expect(r.perceived).toBeCloseTo(r.velo + (r.extension - r.league.extension) * PERCEIVED_PER_METRE, 0);
    const v = veloCurvesOf(s.players[pitcher]!);
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]!.mean).toBeGreaterThanOrEqual(v.at(-1)!.mean);
    const g = lastGames(s, batter);
    expect(g.length).toBeGreaterThan(0);
    expect(g.length).toBeLessThanOrEqual(10);
  });

  it('ranks the regulars on every percentile measure, best first', () => {
    for (const pitching of [false, true]) for (const key of leaderKeys(pitching)) {
      const rows = leaderboard(s, key, pitching);
      for (let i = 1; i < rows.length; i++) expect(rows[i - 1]!.value).toBeGreaterThanOrEqual(rows[i]!.value);
    }
    expect(leaderboard(s, 'xwoba', false).length).toBeGreaterThan(20);
  });

  it('reads without changing the league', () => {
    const before = JSON.stringify(s.lines);
    battedProfileOf(s, batter, false);
    leaderboard(s, 'ev', false);
    releaseOf(s, s.players[pitcher]!);
    expect(JSON.stringify(s.lines)).toBe(before);
  });

  it('marks the pages it draws as free in the view list', () => {
    for (const id of ['battedBallProfile', 'expectedVsActual', 'releasePoint', 'extension', 'veloDistribution', 'rollingWoba', 'leaderboards', 'movementChart']) expect(SAVANT_VIEWS.find((v) => v.id === id)?.gate.kind, id).toBe('free');
  });
});
