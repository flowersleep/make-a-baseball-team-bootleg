/** Optional shared draft method. Missing policy keeps the original Korean draft untouched. */
export interface SimultaneousDraftPolicy {
  firstRound: 'simultaneous-repeat-lottery';
  firstRoundMode?: 'reverse';
  normalRounds: number;
  countedMaximum: number;
  extraRoundsAfterPass: boolean;
  exemptCategories: readonly string[];
  baseSides: Readonly<Record<string, number>>;
  prioritySide: number;
  development: { rounds: number; organizationTarget: number; bonus: number };
  active: {
    minimumCandidates: number;
    maximumCandidates: number;
    regularSalaryMaximum: number;
    exceptionSalaryMaximum: number;
    optionalSecondRound: boolean;
    firstYear: number;
  };
}

/** A sequential amateur draft; no simultaneous nominations, development draft or active draft. */
export interface SequentialDraftPolicy {
  firstRound: 'weighted-order-lottery';
  normalRounds: number;
  lottery: {
    picks: number;
    weights30: readonly number[];
    weights32: readonly number[];
    expansionFirstRoundAfter: number;
  };
  slots: { rounds: number; beyondReference: 'repeat-last'; lateRoundRequest: number };
  rule5: {
    youngEntryMaximumAge: number;
    youngEntrySeasons: number;
    olderEntrySeasons: number;
    claimFee: number;
    returnFee: number;
    retention: 'full-following-season-active-or-return';
  };
}

/** The first-round discriminator prevents a new profile from inheriting Japanese-only procedures. */
export type LeagueDraftPolicy = SimultaneousDraftPolicy | SequentialDraftPolicy;
