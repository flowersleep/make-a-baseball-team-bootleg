/* League scenarios foundation (docs/LEAGUE-SCENARIOS-HANDOFF.md): the catalog, the takeover rules and the medals. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEAGUE_SCENARIOS, scenarioClubName, scenariosFor, type Goal } from '../src/content/scenarios/catalog';
import { decided, goalMet, medalOf, pickClubs, takeoverPackage, tierSpan, type ClubSnapshot, type SeasonRecord } from '../src/content/scenarios/rules';
import { SCENARIOS } from '../src/league/scenarios';
import ko from '../src/i18n/locales/ko.json';
import en from '../src/i18n/locales/en.json';
import ja from '../src/i18n/locales/ja.json';

const KO = ko as Record<string, string>, EN = en as Record<string, string>, JA = ja as Record<string, string>;
const season = (o: Partial<SeasonRecord>, year = 2027): SeasonRecord => ({ year, rank: 5, leagueRank: 5, wins: 70, postseason: false, seriesWon: 0, final: false, title: false, division: false, crowdAvg: 10_000, homegrown: 0, ownPark: false, employed: true, ...o });

describe('the catalog', () => {
  it('has its own scenarios for every league, ids apart from the existing ones, and texts in three languages', () => {
    const ids = LEAGUE_SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(SCENARIOS.map((s) => s.id as string)).not.toContain(id);
    for (const league of ['kbo', 'npb', 'mlb'] as const) {
      expect(scenariosFor(league).some((s) => s.start.kind === 'takeover'), league).toBe(true);
      expect(scenariosFor(league).filter((s) => s.leagues.length === 1).length, league).toBeGreaterThanOrEqual(league === 'kbo' ? 2 : 5);
    }
    for (const s of LEAGUE_SCENARIOS) for (const part of ['title', 'tagline', 'story1', 'story2', 'goal']) {
      const key = `port.content.scenario.${s.id}.${part}`;
      expect(KO[key], key).toBeTruthy();
      expect(EN[key], key).toBeTruthy();
      expect(JA[key], key).toBeTruthy();
    }
    for (const c of ['sendai', 'montreal', 'nashville', 'saltLake', 'portland', 'charlotte']) expect(scenarioClubName(c)).toBeTruthy();
  });

  it('never names a real club: texts use {club} and the fictional catalog, sources carry no real names', () => {
    // Real names come from the fictional catalog's aliases (the names the Steam build replaces).
    const catalog = JSON.parse(readFileSync('src/presentation/fictional-catalog.json', 'utf8')) as { group: string; field: string; aliases: string[] }[];
    const names = (groups?: string[]) => catalog.filter((r) => (r.field === 'name' || r.field === 'company') && (!groups || groups.includes(r.group))).flatMap((r) => r.aliases).filter((a) => a.length >= 3);
    // Shown texts: no real club, company or league name. Sources: no real club or company name (ids such as 'kbo' stay).
    const shown = names(), real = names(['domestic', 'npb', 'mlb', 'cpbl', 'abl']);
    const texts = Object.entries(KO).filter(([k]) => k.startsWith('port.content.scenario.')).flatMap(([k]) => [KO[k]!, EN[k]!, JA[k]!]);
    const sources = ['src/content/scenarios/catalog.ts', 'src/content/scenarios/rules.ts', 'src/i18n/content-messages.tsv'].map((f) => readFileSync(f, 'utf8'));
    for (const name of shown) for (const t of texts) expect(t.includes(name), `${name} in "${t}"`).toBe(false);
    for (const name of real) for (const src of sources) expect(src.includes(name), name).toBe(false);
    // A takeover of a set club names it by {club} only.
    for (const s of LEAGUE_SCENARIOS) if (s.start.kind === 'takeover' && typeof s.start.pick === 'object' && 'club' in s.start.pick) expect(KO[`port.content.scenario.${s.id}.tagline`]).toContain('{club}');
  });

  it('gives every medal tier goals that are no easier than the tier below', () => {
    for (const s of LEAGUE_SCENARIOS) {
      if (!s.medals) { expect(s.start.kind).toBe('takeover'); continue; }
      for (const tier of ['bronze', 'silver', 'gold'] as const) expect(s.medals[tier].length, `${s.id} ${tier}`).toBeGreaterThan(0);
      for (const tier of ['bronze', 'silver', 'gold'] as const) expect(tierSpan(s.medals[tier]), `${s.id} ${tier}`).toBeGreaterThan(0);
    }
  });
});

describe('taking over a club', () => {
  const clubs: ClubSnapshot[] = [
    { id: 'a', city: 'tokyo', rank: 1, champion: true, market: 90, payroll: 100, lastTitle: 2025 },
    { id: 'b', city: 'tokyo', rank: 6, champion: false, market: 60, payroll: 50, lastTitle: 1981, tenant: true },
    { id: 'c', city: 'nishinomiya', rank: 4, champion: false, market: 70, payroll: 80, lastTitle: 2023 },
    { id: 'd', city: 'sendai', rank: 5, champion: false, market: 20, payroll: 40, lastTitle: null },
    { id: 'e', city: 'fukuoka', rank: 2, champion: false, market: 50, payroll: 90, lastTitle: 2020 },
    { id: 'f', city: 'chiba', rank: 3, champion: false, market: 30, payroll: 60, lastTitle: 2010 },
  ];
  it('picks deterministically by each rule', () => {
    expect(pickClubs('champion', clubs, 2026)).toEqual(['a']);
    expect(pickClubs('worst', clubs, 2026)).toEqual(['b']);
    expect(pickClubs('bottom3', clubs, 2026)).toEqual(['b', 'd', 'c']);
    expect(pickClubs('smallestMarket', clubs, 2026)).toEqual(['d']);
    expect(pickClubs('lowestPayroll', clubs, 2026)).toEqual(['d', 'b', 'f']);
    expect(pickClubs('longestDrought', clubs, 2026)).toEqual(['d']);
    expect(pickClubs({ city: 'tokyo', tenant: true }, clubs, 2026)).toEqual(['b']);
    expect(pickClubs({ club: 'zz' }, clubs, 2026)).toEqual([]);
    expect(pickClubs('choose', clubs, 2026)).toHaveLength(6);
  });
  it('inherits the club and applies the scenario on top', () => {
    const small = LEAGUE_SCENARIOS.find((s) => s.id === 'takeoverSmallMarket')!;
    const p = takeoverPackage(small, clubs[3]!, clubs);
    expect(p.payroll).toEqual({ of: 'leagueAverage', times: 0.6 });
    expect(p.fund).toBe(1);
    expect(p.facilities.indoor).toBe(0); // a small market's club has little
    const ik = takeoverPackage(LEAGUE_SCENARIOS.find((s) => s.id === 'npbIkusei')!, clubs[3]!, clubs);
    expect(ik.facilities.futuresPark).toBe(3);
    const champ = takeoverPackage(LEAGUE_SCENARIOS.find((s) => s.id === 'takeoverDynasty')!, clubs[0]!, clubs);
    expect(champ.trust).toBeGreaterThan(50);
    expect(champ.trustLoss).toBeGreaterThan(1);
    expect(champ.facilities.indoor).toBe(2);
  });
});

describe('medals', () => {
  it('judges goals over their windows', () => {
    const g: Goal = { kind: 'title', within: 3 };
    expect(goalMet(g, [season({}), season({}), season({}), season({ title: true })])).toBe(false);
    expect(goalMet(g, [season({}), season({ title: true })])).toBe(true);
    expect(goalMet({ kind: 'postseasonStreak', seasons: 2 }, [season({ postseason: true }), season({ postseason: true })])).toBe(true);
    expect(goalMet({ kind: 'crowd', within: 5, times: 1.5 }, [season({ crowdAvg: 10_000 }), season({ crowdAvg: 15_000 })])).toBe(true);
    expect(goalMet({ kind: 'endStreak', before: 9 }, [season({ rivalStreak: 5 }), season({ rivalStreak: 0 })])).toBe(true);
    expect(goalMet({ kind: 'endStreak', before: 9 }, [season({ rivalStreak: 9 }), season({ rivalStreak: 0 })])).toBe(false);
  });
  it('gives the best tier met and decides when the windows close', () => {
    const rebuild = LEAGUE_SCENARIOS.find((s) => s.id === 'takeoverRebuild')!.medals!;
    const run = [season({}), season({ postseason: true }), season({ leagueRank: 1, postseason: true })];
    expect(medalOf(rebuild, run)).toBe('silver');
    expect(decided(rebuild, run).done).toBe(false);
    expect(decided(rebuild, [...run, season({})])).toEqual({ done: true, medal: 'silver' });
    expect(decided(rebuild, [season({ title: true, postseason: true, leagueRank: 1 })])).toEqual({ done: true, medal: 'gold' });
    expect(decided(rebuild, [season({ postseason: true }), season({ employed: false })])).toEqual({ done: true, medal: null });
  });
});
