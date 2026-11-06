/** Optional contract-assignment procedure. Absence preserves legacy roster/waiver behavior. */
export interface LeagueWaiverPolicy {
  claimDays: number;
  withdrawalDays: number;
  repeatWaiverAfterDays: number;
  participationFrom: string;
  participationThrough: string;
  newContractThrough: string;
  sameLeagueFirst: boolean;
  unclaimedContractSeasonBan: boolean;
  transferFee: { base: number; taxRate: number; inputCredit: false; remit: 'immediate' };
  /** Explicit approved game simplification; no refusal/disqualification events are invented. */
  playerResponse: 'accept';
}
