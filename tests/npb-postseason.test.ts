import { expect, it } from 'vitest';
import { rng } from '../src/draftroom';
import { drawProfilePostseason, advanceProfilePostseason } from '../src/league/profile-postseason';
import { nextSeriesDate, result, seriesHighHome, seriesHomeTieClinches, seriesOver, type LiveSeries } from '../src/league/postseason';
import type { StandingRow } from '../src/league/standings';
import { simulateGame } from '../src/league/engine/game';
import type { FieldPos, GameIn, PlayEvent, TeamIn } from '../src/league/engine/types';
import { NPB_POSTSEASON } from '../src/rules/profiles/npb-postseason';
import { NPB_CLUBS } from '../src/rules/profiles/npb-clubs';
import { npbSchedulePlan } from '../src/rules/profiles/npb-schedule';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { gameRules } from '../src/rules/game';
import { registerProfileForTest } from '../src/rules/profile';
import { withEra } from '../src/league/era';

const ids = NPB_CLUBS.map((club) => club.id);
const shape = npbSchedulePlan({ teamIds: ids, year: 2026, seed: 'npb-postseason' });
const row = (teamId: string, w: number, l: number): StandingRow => ({ teamId, w, l, t: 143 - w - l, pct: w / (w + l), rank: 0, gb: 0, rs: 0, ra: 0 });
const table = () => shape.leagues.flatMap((league, side) => league.divisions.flat().map((id, index) => row(id, 90 - side * 10 - index * 5, 50 + side * 10 + index * 5)));
const finish = (xs: LiveSeries[]) => xs.forEach((series) => { series.hw = series.need; series.i = series.need; });
function leagueFinal(year = 2026, rows = table()) {
  const bracket = drawProfilePostseason(year, `${year}-10-01`, rows, shape, NPB_POSTSEASON);
  finish(bracket.live);
  bracket.live = advanceProfilePostseason(bracket, bracket.live, rows, NPB_POSTSEASON)!;
  bracket.stage++;
  return bracket;
}

it('selects the 2026 two-win advantage using the actual challenger and exact threshold', () => {
  const ordinary = leagueFinal();
  expect(ordinary.live.every((series) => series.hw === 1 && series.need === 4 && series.homes.length === 6)).toBe(true);
  for (const [w, l, enhanced] of [[80, 60, true], [80, 59, false], [69, 71, true], [70, 70, true]] as const) {
    const rows = table(); rows[1] = row(rows[1]!.teamId, w, l);
    const series = leagueFinal(2026, rows).live[0]!;
    expect([series.hw, series.need, series.homes.length]).toEqual(enhanced ? [2, 5, 7] : [1, 4, 6]);
  }
  const rows = table(); rows[0] = row(rows[0]!.teamId, 72, 68); rows[1] = row(rows[1]!.teamId, 69, 71);
  expect(leagueFinal(2026, rows).live[0]!.hw).toBe(2); // below .500 independently of the gap
  rows[1] = row(rows[1]!.teamId, 70, 70);
  expect(leagueFinal(2026, rows).live[0]!.hw).toBe(1); // exactly .500 is not below it
});

it('ends tied CS rounds as soon as the higher seed cannot be passed, including after save/reload', () => {
  const first = drawProfilePostseason(2026, '2026-10-01', table(), shape, NPB_POSTSEASON).live[0]!;
  first.hw = 1; first.i = 1;
  expect(seriesOver(first)).toBe(false); expect(seriesHomeTieClinches(first)).toBe(true);
  expect(nextSeriesDate(first)).toBe('2026-10-02'); // no inherited Korean travel day after game 2
  first.i = 2;
  const resumed = JSON.parse(JSON.stringify(first)) as LiveSeries;
  expect(seriesOver(resumed)).toBe(true); expect(result(resumed).winner).toBe(first.high);
  const final = leagueFinal().live[0]!;
  final.hw = 2; final.lw = 1; final.i = 4;
  expect(seriesOver(final)).toBe(false); expect(seriesHomeTieClinches(final)).toBe(true);
  final.i++;
  expect(seriesOver(final)).toBe(true); expect(result(final).winner).toBe(final.high);
});

it('alternates final-series home leagues and retains the G8/G9 venue and travel rules', () => {
  for (const year of [2026, 2027]) {
    const bracket = leagueFinal(year); finish(bracket.live);
    const final = advanceProfilePostseason(bracket, bracket.live, table(), NPB_POSTSEASON)![0]!;
    expect(final.high).toBe(year % 2 === 0 ? ids[0] : ids[6]);
    expect(final.completion?.decisiveAfter).toBe(7);
    final.hw = 3; final.lw = 3; final.i = 7;
    expect(seriesOver(final)).toBe(false); expect(seriesHighHome(final)).toBe(true);
    expect(nextSeriesDate(final)).toBe(new Date(Date.parse(final.date) + 2 * 86400000).toISOString().slice(0, 10));
    final.i++;
    expect(seriesHighHome(final)).toBe(false);
    final.i = 12; expect(seriesHighHome(final)).toBe(false); // documented game assumption after game 9
    final.hw++; expect(seriesOver(final)).toBe(true);
  }
});

const positions: FieldPos[] = ['CF', 'SS', '2B', '1B', '3B', 'LF', 'RF', 'DH', 'C'];
const team = (teamId: string): TeamIn => ({ teamId,
  lineup: positions.map((pos, i) => ({ id: `${teamId}-b${i}`, bats: 'R', contact: 50, power: 50, eye: 50, speed: 50, defense: 50, pos })),
  starter: { id: `${teamId}-sp`, throws: 'R', stuff: 55, command: 55, breaking: 55, stamina: 55, pitchLimit: 90 }, bullpen: [],
});
const game = (): GameIn => ({ gameId: 'cs-draw', home: team('home'), away: team('away'), maxInnings: 12, park: 1, homeTieClinches: true });

it('keeps twelve innings through game seven and lets game eight continue to a winner', () => {
  const restore = registerProfileForTest(NPB_PROFILE);
  try {
    withEra({ league: 'npb' }, () => {
      const context = { year: 2026, homeId: 'npb-p01', awayId: 'npb-c01', phase: 'postseason' as const };
      expect(gameRules({ ...context, decisive: false }).maxInnings).toBe(12);
      const rules = gameRules({ ...context, decisive: true });
      expect(rules.maxInnings).toBeNull();
      let witnessed = false;
      for (let index = 0; index < 1000 && !witnessed; index++) {
        const seed = `npb-final-extra-${index}`;
        const ordinary = simulateGame({ ...game(), homeTieClinches: false }, rng(seed));
        if (ordinary.result !== 'tie') continue;
        const decisive = simulateGame({ ...game(), homeTieClinches: false, rules }, rng(seed));
        expect(decisive.innings).toBeGreaterThan(12); expect(decisive.result).not.toBe('tie'); witnessed = true;
      }
      expect(witnessed).toBe(true);
    });
  } finally { restore(); }
});

it('omits the bottom of the twelfth only for a clinching draw, with original earlier innings intact', () => {
  const log: PlayEvent[] = [];
  const out = simulateGame(game(), () => 0.99, log);
  expect(out.result).toBe('tie'); expect(out.innings).toBe(12);
  expect(out.home.lineScore).toHaveLength(11); expect(out.away.lineScore).toHaveLength(12);
  expect(log.some((event) => event.k === 'pa' && event.i === 11 && !event.top)).toBe(true);
  expect(log.some((event) => event.k === 'pa' && event.i === 12 && !event.top)).toBe(false);
  expect(simulateGame({ ...game(), homeTieClinches: false }, () => 0.99).home.lineScore).toHaveLength(12);
});

it('stops a bottom-twelfth rally exactly at the clinching tying plate appearance', () => {
  let witnessed = false;
  for (let index = 0; index < 3000 && !witnessed; index++) {
    const seed = `npb-cs-clinch-${index}`;
    const out = simulateGame(game(), rng(seed));
    if (out.innings !== 12 || out.result !== 'tie' || out.home.lineScore.length !== 12 || !out.home.lineScore[11]) continue;
    const log: PlayEvent[] = []; simulateGame(game(), rng(seed), log);
    const last = log.filter((event) => event.k === 'pa').at(-1)!;
    expect(last).toMatchObject({ k: 'pa', i: 12, top: false });
    if (last.k === 'pa') { expect(last.score[0]).toBe(last.score[1]); expect(last.outs).toBeLessThan(3); }
    witnessed = true;
  }
  expect(witnessed).toBe(true);
}, 20000);
