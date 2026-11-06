import type { LeagueRegistrationPolicy } from '../registration';
import { NPB_POLICY, NPB_RULES } from './npb-rules';

export const NPB_REGISTRATION: LeagueRegistrationPolicy = {
  deregistrationDays: NPB_POLICY.roster.deregistrationDays,
  minimumFirstTeam: 26,
  foreign: {
    ownershipLimit: NPB_POLICY.foreign.ownershipLimit,
    cpuRecruitingTarget: NPB_POLICY.foreign.cpuRecruitingTarget,
    registered: NPB_POLICY.foreign.registered,
    expansionRegistered: NPB_POLICY.foreign.expansionRegistered,
    registeredPerRole: NPB_POLICY.foreign.registeredPerRole,
    game: NPB_POLICY.foreign.bench,
    gamePerRole: NPB_POLICY.foreign.benchPerRole,
    domesticAfterSeasons: NPB_RULES.freeAgency.seasonsHighSchool,
  },
  development: {
    registerFrom: NPB_RULES.development!.registerFrom,
    registerThrough: NPB_POLICY.roster.developmentRegistrationUntil,
    minimumSalary: NPB_POLICY.salary.developmentMinimum,
    freeContractReentry: { waitDays: 1, participationReleaseSameSeasonBan: true },
    renewal: { automaticAfterSeasons: 3, firstSeasonCutoff: '07-01', automaticReleaseOn: '11-30', formerRegisteredAnnualChoice: true },
  },
  postseason: { leagueSeriesRegistered: NPB_RULES.league.firstTeam.registered, championshipRegistered: NPB_RULES.league.postseasonEntry.registered },
};
