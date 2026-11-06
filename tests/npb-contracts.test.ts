import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { NPB_CONTRACTS } from '../src/rules/profiles/npb-contracts';
import { foreignContract, rookieContract, renewSalary, renewalFloor, storedFromUsd, usdFromStored, overseasFaEligible, slotBonus } from '../src/league/contracts';
import { compensationCash, countsTowardExternalLimit, faGrades, foundingCompensationExempt, queuedDecision } from '../src/league/market';
import { abroadDeal, faPrice } from '../src/league/fa';
import { bonusAsk } from '../src/league/userclub';
import { isForeignFreeAgent, foreignRoomAt } from '../src/league/foreignfa';
import { npbMarket, postingCandidates } from '../src/league/posting';
import { hashUnit } from '../src/draftroom';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';
import type { Player } from '../src/model/types';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });

function sampleState() { return buildNpbProfileFixture().snapshot!.state as LeagueState; }
function samplePlayer() {
  const s = sampleState();
  const p = Object.values(s.players)[0]!;
  p.proSince = 2010;
  p.service.creditedSeasons = 4;
  p.contract = { teamId: p.teamId!, kind: 'standard', signedIn: 2025, signingBonus: 0, salaries: [{ season: 2026, amount: 10_000 }] };
  p.career = [{ year: 2026, teamId: p.teamId!, age: 25, days: 10, bat: null, pit: null, war: -2 }];
  return { s, p };
}

it('converts USD contracts using fixed yen storage without changing the original won conversion', () => {
  expect(storedFromUsd(1_000_000)).toBe(15_000);
  expect(usdFromStored(15_000)).toBe(1_000_000);
  expect(foreignContract('x', 2027, { bonus: 0, salary: 3_000_000, options: 0 }, false).salaries[0]!.amount).toBe(45_000);
  setEra(null);
  expect(storedFromUsd(1_000_000)).toBe(140_000);
  expect(foreignContract('x', 2027, { bonus: 0, salary: 3_000_000, options: 0 }, false).salaries[0]!.amount).toBe(252_000);
});

it('applies yen rookie/development floors and the legal salary reduction boundary after rounding', () => {
  expect(rookieContract('x', 2027, 0).salaries[0]!.amount).toBe(420);
  expect(rookieContract('x', 2027, 0, true).salaries[0]!.amount).toBe(240);
  expect(slotBonus(1, 14)).toBe(10_000);
  expect(slotBonus(14, 14)).toBeGreaterThan(0);
  const { p } = samplePlayer();
  expect(renewalFloor(10_000, 2027)).toBe(7_500);
  expect(renewSalary(p, 2027)).toBeGreaterThanOrEqual(7_500);
  p.contract!.salaries[0]!.amount = 10_001;
  expect(renewSalary(p, 2027)).toBeGreaterThanOrEqual(Math.ceil(10_001 * 0.6));
  expect(renewalFloor(420, 2027)).toBe(420);
  const price = faPrice(p, 2027);
  expect(price.annual).toBeGreaterThanOrEqual(420);
  expect(price.annual).toBeLessThanOrEqual(NPB_CONTRACTS.fa.price.max);
});

it('uses previous salary and registration/age rank ties rather than the three-year Korean ranking', () => {
  const { s, p } = samplePlayer();
  const team = p.teamId!;
  const players = Array.from({ length: 11 }, (_, i) => {
    const x = structuredClone(p); x.id = `rank-${i}`; x.birthday = '2000-01-01';
    x.contract!.salaries = [{ season: 2024, amount: i === 3 ? 200_000 : 1 }, { season: 2025, amount: i === 3 ? 200_000 : 1 }, { season: 2026, amount: 11_000 - i * 1_000 }];
    return x;
  });
  s.players = Object.fromEntries(players.map((x) => [x.id, x]));
  s.rosters = { [team]: { active: players.map((x) => x.id), futures: [], third: [] } };
  expect(faGrades(s, 2027, players)).toMatchObject({ 'rank-2': 'A', 'rank-3': 'B', 'rank-10': 'C' });
  players[3]!.contract!.salaries[2]!.amount = 9_000;
  players[3]!.career[0]!.days = 5;
  expect(faGrades(s, 2027, players)['rank-3']).toBe('A');
  players[3]!.career[0]!.days = 10;
  players[3]!.birthday = '2001-01-01';
  expect(faGrades(s, 2027, players)['rank-3']).toBe('A');
});

it('keeps repeated FA human protection while halving only cash, and excludes C from signing limits', () => {
  expect(compensationCash('A', 10_000)).toEqual({ withPlayer: 5_000, cashOnly: 8_000 });
  expect(compensationCash('A', 10_000, 0.5)).toEqual({ withPlayer: 2_500, cashOnly: 4_000 });
  expect(compensationCash('B', 10_000, 0.5)).toEqual({ withPlayer: 2_000, cashOnly: 3_000 });
  expect(countsTowardExternalLimit('C')).toBe(false);
  expect(countsTowardExternalLimit('A')).toBe(true);
  expect(foundingCompensationExempt()).toBe(false);
  const { s, p } = samplePlayer();
  const item = { kind: 'protect' as const, fa: p.id, grade: 'A' as const, from: s.teams[1]!.id, to: p.teamId!, salary: 10_000, cashMultiplier: 0.5 };
  expect(queuedDecision(s, item, 2027)).toMatchObject({ kind: 'faProtect', protect: 28 });
});

it('separates overseas eligibility and disables leaving the Japanese profile for Japan', () => {
  const { s, p } = samplePlayer();
  p.service.creditedSeasons = 8;
  expect(overseasFaEligible(p)).toBe(false);
  expect(abroadDeal(s, p, 2027)).toBeNull();
  p.service.creditedSeasons = 9;
  expect(overseasFaEligible(p)).toBe(true);
  p.service.lastFreeAgencyAt = 8;
  expect(overseasFaEligible(p)).toBe(false);
  p.service.creditedSeasons = 12;
  expect(overseasFaEligible(p)).toBe(true);
  let draws = 0;
  expect(npbMarket(p, 2027, () => { draws++; return 0; }, 0, 1)).toBeNull();
  expect(draws).toBe(0);
});

it('permits a failed posting again next winter but never twice in the same winter', () => {
  const { s, p } = samplePlayer();
  p.birthday = '2000-01-01'; p.scouting.current = 80;
  let n = 0; while (hashUnit(`retry-${n}-mlb-dream`) >= 0.1) n++;
  delete s.players[p.id]; p.id = `retry-${n}`; s.players[p.id] = p;
  s.rosters[p.teamId!] = { active: [p.id], futures: [], third: [] };
  p.service.postedIn = 2025;
  expect(postingCandidates(s, p.teamId!, 2027).map((x) => x.id)).toContain(p.id);
  p.service.postedIn = 2026;
  expect(postingCandidates(s, p.teamId!, 2027).map((x) => x.id)).not.toContain(p.id);
});

it('quotes rookie rank bonuses from yen slots and grants foreign FA at eight seasons without the optional Korean switch', () => {
  const { s, p } = samplePlayer();
  p.amateur.draftRank = 1; p.amateur.intent = null;
  p.contract!.signingBonus = 10_000;
  expect(bonusAsk(p, 14)).toBe(10_000);
  p.amateur.intent = 'college';
  expect(bonusAsk(p, 14)).toBe(13_500);
  p.origin.kind = 'foreign'; p.origin.entryCategory = 'corporate';
  p.service.creditedSeasons = 7;
  expect(isForeignFreeAgent(s, p, 2027)).toBe(false);
  p.service.creditedSeasons = 8;
  expect(isForeignFreeAgent(s, p, 2027)).toBe(true);
  expect(foreignRoomAt(s, p.teamId!, 2027, p.id)).toBeGreaterThan(5);
  expect(foreignRoomAt(s, p.teamId!, 2027, p.id)).toBeLessThanOrEqual(70);
});
