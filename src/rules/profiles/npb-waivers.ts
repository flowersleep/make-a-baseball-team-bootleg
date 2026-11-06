import type { LeagueWaiverPolicy } from '../waivers';
import { NPB_POLICY, NPB_RULES } from './npb-rules';

/** Agreement arts115–123. Tax remittance without input credit is an explicit game-accounting model. */
export const NPB_WAIVERS: LeagueWaiverPolicy = {
  claimDays: NPB_RULES.waiver.days,
  withdrawalDays: NPB_POLICY.waiver.withdrawalDays,
  repeatWaiverAfterDays: NPB_POLICY.waiver.repeatWaiverAfterDays,
  participationFrom: '02-01', participationThrough: '11-30', newContractThrough: '07-31',
  sameLeagueFirst: NPB_POLICY.waiver.sameLeagueFirst,
  unclaimedContractSeasonBan: NPB_POLICY.waiver.cannotSignSameYearIfUnclaimed,
  transferFee: { base: NPB_POLICY.waiver.transferFeeBeforeTax, taxRate: 0.1, inputCredit: false, remit: 'immediate' },
  playerResponse: 'accept',
};
