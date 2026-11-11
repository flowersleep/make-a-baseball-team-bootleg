import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import { foundClub } from '../src/league/expansion';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';
import { NPB_CONTRACTS } from '../src/rules/profiles/npb-contracts';
import { trainingSite, checkTrip, sendTrip, finishTrips } from '../src/league/training';
import { developmentCost, checkDev, sendDev, devSuggestion, campSite, checkCamp, holdCamp, campSuggestion } from '../src/league/development';
import { costOf, checkSpend, spend, independentBudget } from '../src/league/spending';
import { playWorth, seasonMoods } from '../src/league/contractmood';
import { sweepProblem, ownerSweep } from '../src/league/sweep';
import { campaignCost, checkCampaign, runCampaign, allStarDay } from '../src/league/allstar';
import { settleProfileRegistrationDays } from '../src/league/season';
import { cashValue, tradeCashTerms, tradeValue, checkTrade, poolAsk } from '../src/league/trade';
import { rng } from '../src/draftroom';
import { traitsOf } from '../src/league/traits';
import { SALARY } from '../src/league/tuning';
import type { LeagueState } from '../src/league/state';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });
function fixture() {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  foundClub(s, { name: 'Test Comets', short: 'Comets', color: '#6255A4', cityId: NPB_CITIES[0]!.id, parentType: 'midsize', parentName: 'Example', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null, profileAssignment: { league: 'central', farmGroup: 'east' } });
  s.phase = 'offseason'; s.pending = null;
  s.offseason = { year: 2026, step: 0, draft: null, released: [], done: [] };
  const p = Object.values(s.players)[0]!;
  for (const roster of Object.values(s.rosters)) for (const key of ['active', 'futures', 'third'] as const) roster[key] = roster[key].filter((id) => id !== p.id);
  p.teamId = s.user!.teamId; p.status = 'active'; p.proSince = 2026; p.birthday = '2005-01-01';
  p.contract = { teamId: p.teamId, kind: 'standard', signedIn: 2026, signingBonus: 0, salaries: [{ season: 2027, amount: 420 }] };
  s.rosters[p.teamId]!.active.push(p.id);
  s.user!.fund = 5_000_000;
  return { s, p };
}

it('settles actual registration through departure eve, charges the native quote once, and never auto-promotes a returning trainee', () => {
  const { s, p } = fixture();
  s.year = 2027; s.phase = 'regular';
  s.schedule = [{ id: 'before', date: '2027-03-27', home: s.teams[0]!.id, away: s.teams[1]!.id }, { id: 'departure', date: '2027-05-05', home: p.teamId!, away: s.teams[0]!.id }]; s.next = 1;
  s.countedThrough = '2027-05-01';
  s.lines[p.id] = { teamId: p.teamId!, days: 10, registeredDays: 10, lost: 0, bat: null, pit: null };
  const quote = trainingSite('tokyo');
  expect(quote.cost).toBe(350);
  s.user!.fund = quote.cost - 1;
  const before = JSON.stringify(s);
  expect(checkTrip(s, p.id, 'tokyo')).not.toBeNull();
  expect(() => sendTrip(s, p.id, 'tokyo')).toThrow();
  expect(JSON.stringify(s)).toBe(before);
  s.user!.fund = quote.cost;
  sendTrip(s, p.id, 'tokyo');
  expect(s.user!.fund).toBe(0); expect(s.user!.trips!.at(-1)!.cost).toBe(quote.cost);
  expect(s.user!.ledger.at(-1)!.amount).toBe(-quote.cost);
  expect(s.lines[p.id]).toMatchObject({ days: 13, registeredDays: 13 });
  expect(s.demoted?.[p.id]).toBe('2027-05-05');
  expect(s.rosters[p.teamId!]!.active).not.toContain(p.id);
  expect(s.rosters[p.teamId!]!.third).toContain(p.id);
  settleProfileRegistrationDays(s, '2027-05-05');
  expect(s.lines[p.id]!.registeredDays).toBe(13);
  settleProfileRegistrationDays(s, '2027-05-12');
  expect(s.lines[p.id]!.registeredDays).toBe(13);
  finishTrips(s, s.user!.trips!.at(-1)!.until);
  expect(s.abroad?.[p.id]).toBeUndefined();
  expect(s.rosters[p.teamId!]!.active).not.toContain(p.id);
});

it('keeps winter training rosters untouched and uses development prices for suggestions, checks and debits', () => {
  const { s, p } = fixture();
  const roster = JSON.stringify(s.rosters);
  sendTrip(s, p.id, 'florida');
  expect(s.user!.trips!.at(-1)!.cost).toBe(750);
  expect(JSON.stringify(s.rosters)).toBe(roster); expect(s.demoted?.[p.id]).toBeUndefined();
  s.rosters[p.teamId!]!.active = []; s.rosters[p.teamId!]!.futures.push(p.id);
  s.user!.fund = developmentCost('fall') - 1;
  expect(devSuggestion(s, 'fall')).toEqual([]);
  expect(checkDev(s, 'fall', [p.id])).not.toBeNull();
  s.user!.fund++;
  expect(devSuggestion(s, 'fall')).toEqual([p.id]);
  expect(checkDev(s, 'fall', [p.id])).toBeNull();
  sendDev(s, 'fall', [p.id]);
  expect(s.user!.fund).toBe(0); expect(s.user!.ledger.at(-1)!.amount).toBe(-50);
  expect(p.devLog?.at(-1)?.kind).toBe('fall');
});

it('selects and charges the same native camp price while retaining once-per-winter effects', () => {
  const { s } = fixture();
  s.user!.fund = 12_000; expect(campSuggestion(s)).toBe('okinawa');
  const quote = campSite('okinawa'); expect(quote.cost).toBe(3_000);
  s.user!.fund = quote.cost - 1; expect(checkCamp(s, 'okinawa')).not.toBeNull();
  s.user!.fund++;
  holdCamp(s, 'okinawa');
  expect(s.user!.fund).toBe(0); expect(s.user!.ledger.at(-1)!.amount).toBe(-quote.cost);
  expect(() => holdCamp(s, 'home')).toThrow();
  setEra(null); expect(campSite('okinawa').cost).toBe(25_000);
});

it('uses native optional spending and rejects duplicate or invalid purchases without a second charge', () => {
  const { s } = fixture();
  expect(costOf('city', 99, s)).toBe(Infinity);
  const initial = s.user!.fund;
  spend(s, 'city', 99); expect(s.user!.fund).toBe(initial);
  s.user!.fund = costOf('charter') - 1;
  expect(checkSpend(s, 'charter')).not.toBeNull();
  s.user!.fund++;
  spend(s, 'charter'); expect(s.user!.fund).toBe(0);
  expect(s.user!.ledger.at(-1)!.amount).toBe(-60_000);
  s.user!.fund = 60_000; const records = s.user!.ledger.length;
  spend(s, 'charter'); expect(s.user!.fund).toBe(60_000); expect(s.user!.ledger).toHaveLength(records);
  s.user!.fund = costOf('independence', 0, s);
  spend(s, 'independence'); expect(s.user!.fund).toBe(0); expect(s.user!.independent).toBeTruthy();
  independentBudget(s, 2027); expect(Number.isFinite(s.user!.payrollBudget)).toBe(true);
});

it('anchors contract pressure to the yen salary curve and monetary threshold without changing seeded response', () => {
  const { s, p } = fixture(); s.year = 2027; p.service.creditedSeasons = 0;
  p.career = [{ year: 2026, teamId: p.teamId!, age: 21, days: 10, bat: null, pit: null, war: 2 }];
  expect(playWorth(p)).toBeCloseTo(NPB_CONTRACTS.salary.model.freeAgentBase + 2 ** 1.5 * NPB_CONTRACTS.salary.model.freeAgentPerWar);
  setEra(null); expect(playWorth(p)).toBeCloseTo(4_000 + 2 ** 1.5 * SALARY.freeAgentPerWar); setEra({ league: 'npb' });
  p.career[0]!.war = 0;
  const chance = 0.1 + 0.3 * (1 - traitsOf(p).mental / 100);
  for (let seed = 0; ; seed++) if (rng(`${seed}|mood|2027|${p.id}`)() < chance) { s.seed = String(seed); break; }
  p.contract!.salaries = [{ season: 2027, amount: 5_999 }];
  seasonMoods(s); expect(s.moods?.of[p.id]).toBeUndefined();
  p.contract!.salaries[0]!.amount = 6_000;
  seasonMoods(s); expect(s.moods?.of[p.id]).toBeUndefined();
  // v4's WAR-zero price is 3,840: the unchanged 1.6 ratio now binds above the 6,000 floor.
  p.contract!.salaries[0]!.amount = 6_144;
  seasonMoods(s); expect(s.moods?.of[p.id]?.kind).toBe('pressure');
  const repeated = JSON.stringify(s.moods); seasonMoods(s); expect(JSON.stringify(s.moods)).toBe(repeated);
});

it('requires three real surplus years and records one rounded owner withdrawal in native currency', () => {
  const { s } = fixture(); s.user!.fund = 2_000_000;
  s.user!.ledger = [2027, 2028, 2029].map((year) => ({ year, amount: 1_000, label: 'test surplus' }));
  expect(sweepProblem(s, 2028)).not.toBeNull(); expect(sweepProblem(s, 2029)).toBeNull();
  for (let seed = 0; ; seed++) if (rng(`${seed}|sweep|2029`)() < 0.95) { s.seed = String(seed); break; }
  expect(ownerSweep(s, 2029)).toBe(500_000); expect(s.user!.fund).toBe(1_500_000);
  expect(s.user!.ledger.at(-1)).toMatchObject({ amount: -500_000, sweep: true });
  expect(ownerSweep(s, 2029)).toBe(0);
});

it('charges a voting campaign once and counts prior ballots before applying its boost', () => {
  const { s, p } = fixture(); s.year = 2027; s.phase = 'regular';
  s.allStar = { year: 2027, sides: { [p.teamId!]: 'dream' }, candidates: [{ id: p.id, teamId: p.teamId!, side: 'dream', spot: 'SP', fans: 0, players: 0 }], counted: '2027-06-08', tallies: [] };
  const control = structuredClone(s);
  s.user!.fund = campaignCost() - 1;
  const before = JSON.stringify(s);
  expect(checkCampaign(s)).not.toBeNull(); runCampaign(s, '2027-06-15'); expect(JSON.stringify(s)).toBe(before);
  s.user!.fund++;
  allStarDay(control, '2027-06-15');
  runCampaign(s, '2027-06-15');
  expect(s.allStar!.candidates).toEqual(control.allStar!.candidates);
  expect(s.user!.fund).toBe(0); expect(s.user!.ledger.at(-1)!.amount).toBe(-1_000);
  const count = s.user!.ledger.length;
  runCampaign(s, '2027-06-16'); expect(s.user!.ledger).toHaveLength(count);
});


it('uses paired yen trade value units, legal cash increments and native pool-salary rounding', () => {
  const { s, p } = fixture(); s.year = 2027; s.phase = 'postseason';
  expect(cashValue(20_000)).toBe(20); expect(cashValue(30_000)).toBe(25);
  const original = tradeValue(s, p);
  p.contract!.salaries[0]!.amount += 2_000;
  expect(original - tradeValue(s, p)).toBeCloseTo(0.6);
  const other = s.teams.find((team) => team.id !== p.teamId)!.id;
  const badStep = checkTrade(s, other, [p.id], [], { cashIn: 999 }).problem;
  expect(badStep).not.toBeNull();
  expect(checkTrade(s, other, [p.id], [], { cashIn: 1_000 }).problem).toBeNull();
  expect(checkTrade(s, other, [p.id], [], { cashIn: tradeCashTerms().max + 1_000 }).problem).not.toBeNull();
  p.contract!.salaries[0]!.amount = 420;
  p.life = { ...p.life, unsigned: 2027, unsignedAsk: 1_730 };
  s.phase = 'regular';
  s.schedule = ['03-27', '04-01', '05-01'].map((md, i) => ({ id: `round-${i}`, date: `2027-${md}`, home: p.teamId!, away: other })); s.next = 1;
  expect(poolAsk(s, p)).toBe(1_150);
  setEra(null); expect(cashValue(20_000)).toBe(2); expect(tradeCashTerms().step).toBe(10_000);
});
