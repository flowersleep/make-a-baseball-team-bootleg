import { afterEach, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { setEra } from '../src/league/era';
import { registerProfileForTest, type LeagueProfile } from '../src/rules/profile';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import { drawProfilePostseason, advanceProfilePostseason } from '../src/league/profile-postseason';
import { bracketView, result } from '../src/league/postseason';
import { clubStanding } from '../src/league/views';
import { competitionTables } from '../src/league/profile-competition-view';
import type { LeagueSchedule } from '../src/rules/schedule';
import type { ProfilePostseason, SeriesRules } from '../src/rules/postseason';
import type { LeagueState } from '../src/league/state';
import type { Locale } from '../src/i18n';
import messages from '../src/i18n/profiles/competition.json';

const series = (n: number): SeriesRules => ({ wins: (n + 1) / 2, homes: Array(n).fill(true), atLimit: 'extend' });
const format: Exclude<ProfilePostseason, { style: 'legacy' }> = { style: 'mlb12', wildcard: series(3), division: series(5), leagueFinal: series(7), final: series(7), roundRestDays: 1, finalRestDays: 2 };
const ids = Array.from({ length: 32 }, (_, n) => `fixture-${n}`);
const schedule: LeagueSchedule = { games: 162, opponents: { kind: 'legacy' }, interleague: { kind: 'mixed' },
  leagues: [0, 16].map((offset, index) => ({ id: `league-${index}`, divisions: [0, 4, 8, 12].map((n) => ids.slice(offset + n, offset + n + 4)) })) };
const rows = ids.map((teamId, n) => ({ teamId, rank: n + 1, w: 100 - n, l: 62 + n, t: 0, pct: (100 - n) / 162, gb: n,
  rs: 750, ra: 700, games: 162, crowd: 20000, name: `Fixture City ${n + 1} Baseball Club`, short: `Club ${n + 1}`, color: '#4c7c72' }));
let restore: (() => void) | undefined;
afterEach(() => { restore?.(); restore = undefined; setEra(null); });
function fixture() {
  const profile: LeagueProfile = { ...NPB_PROFILE, id: 'mlb', version: 'layout-test', founding: undefined, standings: undefined, postseason: format, schedules: { plan: () => schedule } };
  restore = registerProfileForTest(profile);
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.league = 'mlb'; s.leagueVersion = profile.version; s.phase = 'postseason';
  s.teams = ids.map((id, index) => ({ ...s.teams[index % s.teams.length]!, id, name: rows[index]!.name, short: rows[index]!.short, firstTeamFrom: 2020 }));
  s.bracket = drawProfilePostseason(2026, '2026-10-01', rows, schedule, format);
  setEra(s);
  return s;
}

it('shows eight division races and two wild-card races, keeping the engine order without mutating it', () => {
  const before = JSON.stringify({ rows, schedule });
  const tables = competitionTables(rows, schedule, format, 'en');
  expect(tables).toHaveLength(10);
  for (const [leagueIndex, league] of schedule.leagues.entries()) {
    const own = tables.filter((x) => x.leagueId === league.id);
    expect(own.slice(0, 4).map((x) => x.rows[0]!.teamId)).toEqual([0, 4, 8, 12].map((n) => ids[n + leagueIndex * 16]));
    const wildcard = own[4]!;
    expect(wildcard.cut).toBe(2);
    expect(wildcard.rows).toHaveLength(12);
    expect(wildcard.rows.slice(0, 2).map((x) => x.teamId)).toEqual([ids[leagueIndex * 16 + 1], ids[leagueIndex * 16 + 2]]);
    expect(wildcard.rows[0]!.rank).toBe(1);
    expect(wildcard.rows[0]!.gb).toBe(0);
  }
  expect(JSON.stringify({ rows, schedule })).toBe(before);
});

it('projects all twelve seeds, four byes, and the fixed WC–DS–LCS–final paths in three languages', () => {
  const s = fixture(), before = JSON.stringify(s);
  const views = Object.fromEntries((['ko', 'en', 'ja'] as Locale[]).map((locale) => {
    const v = bracketView(s, locale)!;
    expect(v.rounds.map((r) => r.series.length)).toEqual([4, 4, 2, 1]);
    expect(v.rounds[0]!.series.map((x) => [x.high.teamId, x.low.teamId])).toEqual([
      ['fixture-8', 'fixture-2'], ['fixture-12', 'fixture-1'], ['fixture-24', 'fixture-18'], ['fixture-28', 'fixture-17'],
    ]);
    expect(v.rounds[1]!.series.map((x) => x.high.teamId)).toEqual(['fixture-0', 'fixture-4', 'fixture-16', 'fixture-20']);
    expect(v.rounds[1]!.series.every((x) => x.high.label.includes(messages.bye[locale]))).toBe(true);
    expect(v.rounds[1]!.series[0]!.low.label).toContain(locale === 'ko' ? '2 승자' : locale === 'en' ? '2 winner' : '2勝者');
    expect(v.rounds[1]!.series[1]!.low.label).toContain(locale === 'ko' ? '1 승자' : locale === 'en' ? '1 winner' : '1勝者');
    expect(v.rounds.flatMap((r) => r.series).every((x) => !x.headStart)).toBe(true);
    return [locale, { view: v, tables: competitionTables(rows, schedule, format, locale) }];
  }));
  expect(JSON.stringify(s)).toBe(before);
  if (process.env.COMPETITION_VIEW_REPORT) writeFileSync(process.env.COMPETITION_VIEW_REPORT, JSON.stringify({ league: s, locales: views }));
});

it('keeps the second league qualified and fills later paths with real winners, including upsets', () => {
  const s = fixture(), b = s.bracket!;
  s.user = { teamId: 'fixture-18' } as NonNullable<LeagueState['user']>;
  expect(bracketView(s, 'en')!.ours).not.toContain('Did not qualify');
  for (const x of b.live) { x.lw = x.need; x.i = x.need; }
  s.postseason.push(...b.live.map(result));
  b.live = advanceProfilePostseason(b, b.live, rows, format as Exclude<ProfilePostseason, { style: 'legacy' }>)!; b.stage++;
  const v = bracketView(s, 'en')!;
  expect(v.rounds[1]!.series.map((x) => [x.high.teamId, x.low.teamId])).toEqual([
    ['fixture-0', 'fixture-1'], ['fixture-4', 'fixture-2'], ['fixture-16', 'fixture-17'], ['fixture-20', 'fixture-18'],
  ]);
  expect(v.ours).toContain('Division Series');
  expect(v.rounds[0]!.state).toBe('done');
  expect(v.rounds[1]!.state).toBe('live');
});

it('retains the other league path when one simultaneous series has already finished', () => {
  const s = fixture(), b = s.bracket!, first = b.live.shift()!;
  first.hw = first.need; first.i = first.need; s.postseason.push(result(first));
  const v = bracketView(s)!;
  expect(v.rounds[0]!.series).toHaveLength(4);
  expect(v.rounds[0]!.series.filter((x) => x.state === 'done')).toHaveLength(1);
  expect(v.rounds[0]!.series.filter((x) => x.state === 'live')).toHaveLength(3);
});

it('shows NPB awarded wins separately from played-game chips and retains extra-game policy', () => {
  restore = registerProfileForTest(NPB_PROFILE);
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  setEra(s);
  const schedule = NPB_PROFILE.schedules.plan({ teamIds: s.teams.map((team) => team.id), year: s.year, seed: s.seed });
  const table = s.teams.map((team, n) => ({ ...rows[n]!, teamId: team.id, w: 72, l: 71, pct: 72 / 143 }));
  const format = NPB_PROFILE.postseason as Exclude<ProfilePostseason, { style: 'legacy' }>;
  const b = s.bracket = drawProfilePostseason(s.year, '2026-10-01', table, schedule, format);
  expect(bracketView(s)!.rounds.map((r) => r.series.length)).toEqual([2, 2, 1]);
  for (const x of b.live) { x.hw = x.need; x.i = x.need; }
  s.postseason.push(...b.live.map(result));
  b.live = advanceProfilePostseason(b, b.live, table, format)!; b.stage++;
  const view = bracketView(s, 'ja')!;
  expect(view.rounds[1]!.series.every((x) => x.headStart === 1 && x.games.length === 0)).toBe(true);
  expect(view.rounds[1]!.series.every((x) => x.completion?.atLimit === 'higherSeed')).toBe(true);
  expect(view.rounds[2]!.series[0]!.completion?.decisiveAfter).toBe(7);
});

it('requires complete nonempty three-language strings with matching parameters', () => {
  const params = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort();
  for (const row of Object.values(messages)) for (const locale of ['ko', 'en', 'ja'] as const) {
    expect(row[locale].trim()).not.toBe('');
    expect(params(row[locale])).toEqual(params(row.ko));
  }
});

it('uses the club own division in shared summaries rather than a projected legacy league', () => {
  const s = fixture();
  const own = clubStanding(s, 'fixture-22');
  expect(own.league).toContain('2지구');
  expect(own.table.map((row) => row.teamId).sort()).toEqual(['fixture-20', 'fixture-21', 'fixture-22', 'fixture-23']);
  expect(own.row).not.toBeNull();
});
