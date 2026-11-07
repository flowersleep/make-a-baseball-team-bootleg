import type { SimultaneousDraftPolicy } from '../draft';
import { NPB_BASE_SIDES } from './npb-schedule';
import { NPB_POLICY } from './npb-rules';

/** Explicit game-model values for development recruitment and active-draft candidate counts
 * are documented in docs/NPB-DRAFT-MODEL.md. The official 120 counted-pick ceiling is unchanged at 14 clubs. */
export const NPB_DRAFT: SimultaneousDraftPolicy = {
  firstRound: NPB_POLICY.draft.firstRound,
  normalRounds: NPB_POLICY.draft.defaultPerClubPicks,
  countedMaximum: NPB_POLICY.draft.totalCountedPicks,
  extraRoundsAfterPass: NPB_POLICY.draft.extraPicksIfOtherClubsPass,
  exemptCategories: NPB_POLICY.draft.excludedFromTotal,
  baseSides: NPB_BASE_SIDES,
  prioritySide: 1,
  development: { rounds: 5, organizationTarget: 10, bonus: 300 },
  active: {
    minimumCandidates: NPB_POLICY.activeDraft.minimumCandidates,
    maximumCandidates: 3,
    regularSalaryMaximum: NPB_POLICY.activeDraft.baseSalaryMaximum,
    exceptionSalaryMaximum: NPB_POLICY.activeDraft.oneExceptionSalaryMaximum,
    optionalSecondRound: NPB_POLICY.activeDraft.optionalSecondRound,
    firstYear: NPB_POLICY.activeDraft.firstYear,
  },
};
