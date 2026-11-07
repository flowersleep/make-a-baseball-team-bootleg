import { expect, it } from 'vitest';
import { MLB_COMPETITIVE_BALANCE_TAX, MLB_EXPANSION, MLB_MAJOR_ROSTER, MLB_POLICY, MLB_RULES, mlbCompetitiveBalanceTax, mlbRulesOfYear } from '../src/rules/profiles/mlb-rules';
import { MLB_FEATURES, MLB_UNAVAILABLE_FEATURES } from '../src/rules/profiles/mlb-features';

it('separates club ownership, reserve protection, daily active lists and the single playing farm', () => {
  const lower = MLB_MAJOR_ROSTER.lower.payrollGroups.reduce((sum, row) => sum + row.target, 0);
  expect(MLB_MAJOR_ROSTER.regular.active + MLB_MAJOR_ROSTER.aaa.active + lower).toBe(MLB_RULES.league.rosterLimit);
  expect(MLB_MAJOR_ROSTER.reserveLimit).toBeGreaterThan(MLB_MAJOR_ROSTER.september.active);
  expect(MLB_MAJOR_ROSTER.reserveLimit).toBeLessThan(MLB_MAJOR_ROSTER.organizationLimit);
  expect(MLB_RULES.league.postseasonEntry).toMatchObject({ registered: 26, active: 26 });
  expect(MLB_MAJOR_ROSTER.regular).toMatchObject({ active: 26, pitchers: 13 });
  expect(MLB_MAJOR_ROSTER.september).toMatchObject({ from: '09-01', active: 28, pitchers: 14 });
  expect(MLB_MAJOR_ROSTER.lower.playing).toBe(false);
  expect(MLB_MAJOR_ROSTER.options).toBe(false);
  expect(MLB_MAJOR_ROSTER.nationalityQuota).toBe(false);
  expect(MLB_RULES.foreign).toBeUndefined();
});

it('uses a resetting, single-threshold CBT rather than a hard salary cap or old surcharge tiers', () => {
  expect(MLB_RULES.salaryCap).toBeUndefined();
  expect(MLB_COMPETITIVE_BALANCE_TAX.payrollBasis).toBe('contract-aav-plus-benefits');
  expect(mlbCompetitiveBalanceTax(250_000, 0)).toMatchObject({ excess: 6_000, tax: 1_200, rate: 0.2, consecutiveOverages: 1 });
  expect(mlbCompetitiveBalanceTax(250_000, 1).tax).toBe(1_800);
  expect(mlbCompetitiveBalanceTax(250_000, 2).tax).toBe(3_000);
  expect(mlbCompetitiveBalanceTax(344_000, 6).tax).toBe(50_000);
  expect(mlbCompetitiveBalanceTax(244_000, 6)).toMatchObject({ tax: 0, consecutiveOverages: 0 });
  expect(mlbCompetitiveBalanceTax(243_000, 1).consecutiveOverages).toBe(0);
  expect(() => mlbCompetitiveBalanceTax(-1, 0)).toThrow();
  expect(() => mlbCompetitiveBalanceTax(250_000, 1.5)).toThrow();
});

it('keeps the approved 35-player expansion but uses the newer four-division postseason and post-lottery priority', () => {
  expect(MLB_POLICY.expansion.picksPerNewClub.reduce((a, b) => a + b, 0)).toBe(35);
  expect(MLB_POLICY.expansion.protectedByRound).toEqual([15, 18, 21]);
  expect(MLB_POLICY.expansion.firstDraft).toEqual({ lotteryEligible: false, afterLotteryPicks: 6 });
  expect(MLB_POLICY.postseason.divisionsPerLeague).toBe(4);
  expect(MLB_POLICY.postseason.divisionWinners + MLB_POLICY.postseason.wildCards).toBe(6);
  expect(MLB_EXPANSION.entryFee * 1_000).toBe(2_200_000_000);
  expect(MLB_POLICY.expansion.feeDistribution).toBe('record-only');
});

it('repeats explicit modern rules without enabling unrelated Korean or Japanese subsystems', () => {
  for (const year of [1995, 2026, 2050]) {
    const r = mlbRulesOfYear(year, true);
    expect(r).toMatchObject({ year, gamesPerClub: 162, extraInnings: null, rosterLimit: 175, draftRounds: 20, futuresSimulated: true, territorialPicks: 0, secondDraft: false, posting: false, salaryCap: false });
  }
  expect(MLB_RULES.freeAgency.grade).toBeUndefined();
  expect(MLB_RULES.freeAgency.compensation).toBeUndefined();
  expect(MLB_RULES.military).toBeUndefined();
  expect(MLB_FEATURES).toMatchObject({ nationalTeams: true, overseasKoreans: false, overseasMoves: false, asiaSeries: false });
  expect(MLB_UNAVAILABLE_FEATURES).toEqual(expect.arrayContaining(['pickTrade', 'foreignCap', 'tempForeign', 'faGrades', 'asiaSeries']));
});
