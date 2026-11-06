import type { LeaguePostingMarketPolicy } from '../posting-market';

/** User-approved P-pool100/P-bonus3, 2026-11-07. Prices/initial availability are game
 * assumptions, not real club balances. Legal dates/eligibility are sourced in the options document. */
export const NPB_POSTING_MARKET: LeaguePostingMarketPolicy = {
  application: { opening: '11-01', closing: '12-15' },
  international: {
    opening: '01-15', closing: '12-15', registrationDeadline: '11-01',
    ageExemption: 25, professionalSeasonsExemption: 6,
    pools: { ordinary: 6_679_200, A: 7_357_100, B: 8_034_900 }, availableShare: 1,
    exemptBonusMaximum: 10_000, minorFeeRate: 0.25,
    minorTerm: { ageDate: '06-05', age: 19, older: 6, younger: 7 },
  },
  bonus: { bands: [{ from: 62, dollars: 500_000 }, { from: 65, dollars: 1_000_000 }, { from: 68, dollars: 2_000_000 }, { from: 71, dollars: 3_000_000 }],
    scale: [0.85, 1.15], minimumShare: 0.85, increment: 25_000 },
};
