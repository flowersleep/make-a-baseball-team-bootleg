/** Optional shared draft method. Missing policy keeps the original Korean draft untouched. */
export interface LeagueDraftPolicy {
  firstRound: 'simultaneous-repeat-lottery';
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
