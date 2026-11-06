/** Optional overseas posting market. USD pools are signing authority, not club cash. */
export interface LeaguePostingMarketPolicy {
  application: { opening: string; closing: string };
  international: {
    opening: string; closing: string; registrationDeadline: string;
    ageExemption: number; professionalSeasonsExemption: number;
    pools: { ordinary: number; A: number; B: number };
    availableShare: number;
    exemptBonusMaximum: number;
    minorFeeRate: number;
    minorTerm: { ageDate: string; age: number; older: number; younger: number };
  };
  bonus: { bands: readonly { from: number; dollars: number }[]; scale: readonly [number, number]; minimumShare: number; increment: number };
}
