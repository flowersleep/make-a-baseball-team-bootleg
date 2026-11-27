/* The real past before a game's first season (real-history.ts): the real table and champion for every season
   before the start year, none after it, the takeover screen reading them, and the original game untouched with the
   club content off. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLeague } from '../src/league/history';
import { setEra } from '../src/league/era';
import { realSeasons, shownChampion } from '../src/league/real-history';
import { takeoverSnapshots } from '../src/league/club-takeover';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { npbInitial } from './npb-shared';
import { mlbInitial } from './mlb-shared';
import type { LeagueState } from '../src/league/state';

afterEach(() => { setEra(null); vi.unstubAllEnvs(); });
const season = (s: LeagueState, year: number) => s.history.find((h) => h.year === year)!;

describe('real history', () => {
  it('holds every season of the three leagues with a club id per row', () => {
    expect(realSeasons('kbo').map((x) => x.y)).toEqual(Array.from({ length: 44 }, (_, i) => 1982 + i));
    expect(realSeasons('npb').map((x) => x.y)).toEqual(Array.from({ length: 76 }, (_, i) => 1950 + i));
    expect(realSeasons('mlb').map((x) => x.y)).toEqual(Array.from({ length: 125 }, (_, i) => 1901 + i));
    expect(realSeasons('kbo').at(-1)).toMatchObject({ y: 2025, c: 'lg', r: 'hanwha' });
    expect(realSeasons('npb').at(-1)).toMatchObject({ y: 2025, c: 'npb-p01', r: 'npb-c02' });
    expect(realSeasons('mlb').at(-1)).toMatchObject({ y: 2025, c: 'mlb-lan', r: 'mlb-tor' });
  });

  it('gives a 2026 KBO game every real season from 1982, and the takeover screen the real last season', () => {
    const s = createLeague('real-history-kbo');
    expect(s.year).toBe(2026);
    const years = s.history.map((h) => h.year);
    for (let y = 1982; y <= 2025; y++) expect(years, String(y)).toContain(y);
    expect(years.every((y) => y < 2026)).toBe(true);
    expect(season(s, 1982).champion).toBe('doosan');
    expect(season(s, 1982).recordOnly).toBe(true);
    expect(season(s, 2025)).toMatchObject({ realChampion: 'lg', real: true });
    expect(season(s, 2025).realTable!.slice(0, 3).map((r) => [r.teamId, r.w, r.l, r.t, r.rank])).toEqual([['lg', 85, 56, 3, 1], ['hanwha', 83, 57, 4, 2], ['ssg', 75, 65, 4, 3]]);
    const snap = Object.fromEntries(takeoverSnapshots(s).map((c) => [c.id, c]));
    expect(snap.lg).toMatchObject({ rank: 1, champion: true, lastTitle: 2025 });
    expect(snap.kiwoom).toMatchObject({ rank: 10, champion: false });
    expect([snap.lotte!.lastTitle, snap.hanwha!.lastTitle, snap.kia!.lastTitle, snap.nc!.lastTitle]).toEqual([1992, 1999, 2024, 2020]);
  }, 600_000);

  it('stops at the year a past game starts', () => {
    const s = createLeague('real-history-past', undefined, -10);
    expect(s.year).toBe(2016);
    expect(Math.max(...s.history.map((h) => h.year))).toBe(2015);
    expect(season(s, 2015)).toMatchObject({ realChampion: 'doosan', real: true });
    expect(takeoverSnapshots(s).find((c) => c.id === 'samsung')).toMatchObject({ rank: 1, champion: false, lastTitle: 2014 });
  }, 600_000);

  it('gives NPB and MLB games their leagues\' real seasons before the start year', () => {
    vi.stubEnv('VITE_LEAGUES', 'npb,mlb');
    const npb = npbInitial();
    expect(npb.year).toBe(2024);
    expect(Math.max(...npb.history.map((h) => h.year))).toBe(2023);
    expect(npb.history[0]!.year).toBe(1950);
    expect(shownChampion(season(npb, 2023))).toBe('npb-c02');
    expect(season(npb, 1965).champion).toBe('npb-c01');
    setEra(null);
    const restore = registerProfileForTest(MLB_PROFILE);
    try {
      const mlb = mlbInitial();
      expect(mlb.history[0]!.year).toBe(1901);
      expect(shownChampion(season(mlb, 2025))).toBe('mlb-lan');
      expect(shownChampion(season(mlb, 2016))).toBe('mlb-chn');
      expect(shownChampion(season(mlb, 1994))).toBeNull();
    } finally { restore(); }
  }, 900_000);
});
