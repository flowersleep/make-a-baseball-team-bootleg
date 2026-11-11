import * as contentFlags from '../src/content/flags';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { ModuleKind, ScriptTarget, createSourceFile, isFunctionDeclaration, transpileModule } from 'typescript';
import { rng } from '../src/draftroom';
import { k } from '../src/i18n';
import type { Player, PlayerId, TeamId } from '../src/model/types';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { createHistoryState } from '../src/league/history';
import { executeProfileTrade, profileTradeProblem } from '../src/league/profile-trade';
import { movePlayer } from '../src/league/market';
import { moveNews } from '../src/league/movenews';
import * as nfs from '../src/league/nfs';
import { ageIn, currentValue, draftClass } from '../src/league/players';
import { emptyBat, emptyPit, firstTeamIds, type LeagueState } from '../src/league/state';
import { clubStrategy, createClubStrategyContext, planFactor, planGuard, spotOf } from '../src/league/strategy';
import { aiDeadlineDeals, logTransaction, tradableOf, tradeValue } from '../src/league/trade';
import { TRADES } from '../src/league/tuning';

type Deal = typeof aiDeadlineDeals;
let removeProfile: (() => void) | undefined;
let template: Player;
beforeAll(() => {
  removeProfile = registerProfileForTest(MLB_PROFILE);
  setEra({ league: 'mlb' });
  template = draftClass('mlb-trade-cache-actual-source', 2025)[0]!;
});
afterEach(() => { vi.restoreAllMocks(); setEra(null); });
afterAll(() => { removeProfile?.(); setEra(null); });

/** Execute the actual production function, restoring only the pre-optimization NFS expression.
 * All selection, valuation, sorting, mutation and news functions remain the real implementations;
 * this is not a second hand-written implementation of the trading rules. */
function referenceDeal(kind: 'uncached' | 'missing-invalidation' | 'missing-context-invalidation' = 'uncached'): Deal {
  const text = readFileSync(new URL('../src/league/trade.ts', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const parsed = createSourceFile('trade.ts', text, ScriptTarget.ES2022, true);
  const declaration = parsed.statements.find(node => isFunctionDeclaration(node) && node.name?.text === 'aiDeadlineDeals');
  if (!declaration) throw new Error('Missing actual deadline-deal function');
  let body = declaration.getText(parsed).replace(/^export /, '');
  if (kind === 'uncached') {
    const context = /  let strategyContext = [^\n]+;\n/;
    const plans = '  const plans = new Map(clubs.map((id) => [id, strategyContext ? clubStrategy(s, id, strategyContext) : clubStrategy(s, id)]));';
    const cache = /  const keptCache = [^\n]+;\n/;
    const lookup = /  const keptBy = \(id: TeamId\) => \{\n[\s\S]*?\n  \};/;
    if (!context.test(body) || !body.includes(plans) || !cache.test(body) || !lookup.test(body)) throw new Error('Cache oracle must be reviewed after the production function changes');
    body = body.replace(context, '').replace(plans, '  const plans = new Map(clubs.map((id) => [id, clubStrategy(s, id)]));')
      .replace(cache, '').replace(lookup, '  const keptBy = (id: TeamId) => new Set(aiNotForSale(s, id));');
  }
  if (body.split('    keptCache?.clear();').length !== 2) throw new Error('Expected exactly one successful-trade invalidation');
  if (body.split('    strategyContext = undefined;').length !== 2) throw new Error('Expected exactly one strategy-snapshot invalidation');
  if (kind !== 'missing-context-invalidation') body = body.replace('    keptCache?.clear();\n', '');
  if (kind !== 'missing-invalidation') body = body.replace('    strategyContext = undefined;\n', '');
  const javascript = transpileModule(body, { compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.None } }).outputText;
  const dependencies = {
    firstTeamIds, clubStrategy, createClubStrategyContext, TRADES, aiNotForSale: nfs.aiNotForSale, tradableOf, spotOf, ageIn,
    currentValue, tradeValue, planFactor, planGuard, movePlayer, executeProfileTrade, profileTradeProblem, logTransaction, __i18n_k: k,
    shortOf: (s: LeagueState, id: TeamId | null) => s.teams.find(team => team.id === id)?.short ?? '-', moveNews,
  };
  return new Function(...Object.keys(dependencies), `${javascript}\nreturn aiDeadlineDeals;`)(...Object.values(dependencies)) as Deal;
}

/** A compact transaction fixture, not a season or performance fixture. Every club owns twenty
 * standard-contract players. The first sale takes the sole seller's core age from 30.2 to 29.65,
 * changing its mode from rebuild to balanced and protecting its second-best veteran. */
function fixture(league: 'mlb' | 'kbo') {
  setEra(league === 'mlb' ? { league } : null);
  const s = createHistoryState(`trade-cache-${league}`);
  s.year = 2026; s.phase = 'regular';
  if (league === 'mlb') s.profileCalendar = { year: 2026, date: '2026-07-22', completed: [] };
  const clubs = firstTeamIds(s), buyers = clubs.slice(0, 2), seller = clubs[league === 'mlb' ? 14 : clubs.length - 1]!;
  const roles: { role: Player['role']; position: Player['position'] }[] = [
    ...Array.from({ length: 7 }, () => ({ role: 'SP' as const, position: null })),
    ...Array.from({ length: 4 }, () => ({ role: 'RP' as const, position: null })),
    ...Array.from({ length: 3 }, () => ({ role: 'C' as const, position: 'C' as const })),
    ...(['1B', '2B', '3B', 'SS'] as const).map(position => ({ role: 'IF' as const, position })),
    ...(['LF', 'RF'] as const).map(position => ({ role: 'OF' as const, position })),
  ];
  for (const teamId of clubs) {
    const roster: PlayerId[] = [];
    for (const [index, role] of roles.entries()) {
      const p = structuredClone(template), buyer = buyers.includes(teamId), selling = teamId === seller;
      p.id = `${teamId}:trade:${index}`; p.name = p.id; p.teamId = teamId; p.status = 'active';
      p.role = role.role; p.position = role.position; p.proSince = 2020; p.career = [];
      p.birthday = `${2026 - (selling ? index === 14 ? 34 : 30 : buyer && role.role === 'OF' ? 23 : 29)}-01-01`;
      p.service = { creditedSeasons: 0, carriedDays: 0, military: 'exempt' };
      p.contract = { teamId, kind: 'standard', signedIn: 2025, signingBonus: 0, salaries: [{ season: 2026, amount: league === 'mlb' ? 780 : 3000 }] };
      delete p.origin.pickVia;
      let grade = 50, future = 50;
      if (buyer) grade = role.role === 'SP' ? 80 : role.role === 'RP' ? 65 : role.role === 'C' ? 75 : role.role === 'IF' ? 20 : 48;
      if (selling) grade = index === 0 ? 80 : index === 14 ? 60 : index === 15 ? 59 : index === 16 ? 56 : 50;
      future = buyer && role.role === 'OF' ? 65 : grade;
      for (const key of Object.keys(p.scouting.tools)) (p.scouting.tools as Record<string, number>)[key] = grade;
      for (const key of Object.keys(p.scouting.futureTools)) (p.scouting.futureTools as Record<string, number>)[key] = future;
      p.scouting.current = grade; p.scouting.futureValue = future;
      s.players[p.id] = p; roster.push(p.id);
    }
    s.rosters[teamId] = { active: [...roster], futures: [], third: [] };
  }
  s.history = [{ year: 2025, table: clubs.map((teamId, i) => ({ teamId, rank: i + 1, w: 0, l: 0, t: 0, pct: 0, gb: 0, rs: 0, ra: 0 })),
    champion: null, series: [], totals: { bat: emptyBat(), pit: emptyPit(), games: 0 } }];
  return { s, buyers, seller, newlyProtected: `${seller}:trade:15`, firstSale: `${seller}:trade:14`, secondSale: `${seller}:trade:16` };
}

function execute(deal: Deal, base: LeagueState, attempt?: number) {
  const s = structuredClone(base); setEra(s);
  const random = rng('deadline-cache-rng-trace'), draws: number[] = [];
  deal(s, () => { const value = random(), returned = attempt ?? value * TRADES.ai.chance; draws.push(returned); return returned; });
  return { s, draws, nextDraw: random() };
}

describe('MLB transaction-local NFS cache', () => {
  it('matches the uncached actual function through two sales and a changed NFS list', () => {
    const input = fixture('mlb');
    expect(clubStrategy(input.s, input.seller).mode).toBe('rebuild');
    expect(nfs.aiNotForSale(input.s, input.seller)).not.toContain(input.newlyProtected);
    const calls = vi.spyOn(nfs, 'aiNotForSale');
    const expected = execute(referenceDeal(), input.s), originalCalls = calls.mock.calls.length;
    calls.mockClear();
    const actual = execute(aiDeadlineDeals, input.s), cachedCalls = calls.mock.calls.length;
    expect(actual.s.transactions).toHaveLength(2);
    expect(actual.s.players[input.firstSale]!.teamId).toBe(input.buyers[0]);
    expect(actual.s.players[input.secondSale]!.teamId).toBe(input.buyers[1]);
    expect(actual.s.players[input.newlyProtected]!.teamId).toBe(input.seller);
    expect(clubStrategy(actual.s, input.seller).mode).toBe('balanced');
    expect(nfs.aiNotForSale(actual.s, input.seller)).toContain(input.newlyProtected);
    expect(actual).toEqual(expected);
    expect(cachedCalls).toBeLessThan(originalCalls);
    // Demonstrate that this fixture detects a cache that survives a completed trade.
    const stale = execute(referenceDeal('missing-invalidation'), input.s);
    expect(stale.s).not.toEqual(expected.s);
    const staleStrategy = execute(referenceDeal('missing-context-invalidation'), input.s);
    expect(staleStrategy.s).not.toEqual(expected.s);
  });

  it('does not reuse an NFS snapshot across separate invocations', () => {
    const { s } = fixture('mlb'), baseline = referenceDeal();
    const expected = execute(baseline, execute(baseline, s).s);
    const actual = execute(aiDeadlineDeals, execute(aiDeadlineDeals, s).s);
    expect(actual).toEqual(expected);
  });

  it('leaves rejected random attempts lazy and preserves the exact random stream', () => {
    const { s } = fixture('mlb'), calls = vi.spyOn(nfs, 'aiNotForSale');
    const expected = execute(referenceDeal(), s, 0.99);
    const actual = execute(aiDeadlineDeals, s, 0.99);
    expect(actual).toEqual(expected);
    expect(actual.s).toEqual(s);
    expect(actual.draws.length).toBeGreaterThan(0);
    expect(calls).not.toHaveBeenCalled();
  });

  it('keeps the KBO uncached path, state and random draws unchanged', () => {
    vi.spyOn(contentFlags, 'clubContentEnabled').mockReturnValue(false);
    const { s } = fixture('kbo'), calls = vi.spyOn(nfs, 'aiNotForSale');
    const expected = execute(referenceDeal(), s), originalCalls = calls.mock.calls.length;
    calls.mockClear();
    const actual = execute(aiDeadlineDeals, s);
    expect(actual.s.transactions).toHaveLength(2);
    expect(actual).toEqual(expected);
    expect(calls).toHaveBeenCalledTimes(originalCalls);
  });

  it('matches all thirty original club plans for both historical and current standings without mutating state', () => {
    const { s } = fixture('mlb'), clubs = firstTeamIds(s);
    for (const recordedScores of [false, true]) {
      if (recordedScores) s.scores = clubs.map((id, i) => ({ id: `strategy:${i}`, date: '2026-07-21', home: id,
        away: clubs[(i + 1) % clubs.length]!, hs: i % 3 + 1, as: (i + 2) % 3 + 1 }));
      const before = JSON.stringify(s), context = createClubStrategyContext(s);
      for (const id of clubs) expect(clubStrategy(s, id, context)).toEqual(clubStrategy(s, id));
      expect(JSON.stringify(s)).toBe(before);
    }
  });

  it('rejects snapshots belonging to another state, year, phase or club', () => {
    const { s, buyers } = fixture('mlb'), context = createClubStrategyContext(s), teamId = buyers[0]!;
    expect(() => clubStrategy(structuredClone(s), teamId, context)).toThrow('Invalid club strategy context');
    s.year++;
    expect(() => clubStrategy(s, teamId, context)).toThrow('Invalid club strategy context');
    s.year--;
    s.phase = 'offseason';
    expect(() => clubStrategy(s, teamId, context)).toThrow('Invalid club strategy context');
    s.phase = 'regular';
    expect(() => clubStrategy(s, 'unknown-club', context)).toThrow('Invalid club strategy context');
  });
});
