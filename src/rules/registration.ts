/** Optional strict registration rules. Absence preserves the original KBO roster flow. */
export interface LeagueRegistrationPolicy {
  deregistrationDays: number;
  minimumFirstTeam: number;
  foreign: {
    /** Null means no foreign-specific ownership limit; the organization's roster limit still applies. */
    ownershipLimit: number | null;
    cpuRecruitingTarget: number;
    registered: number;
    expansionRegistered: number;
    registeredPerRole: number;
    game: number;
    gamePerRole: number;
    domesticAfterSeasons?: number;
  };
  development: {
    registerFrom: string; registerThrough: string; minimumSalary: number;
    /** A new development contract follows a published free contract, never a unilateral conversion. */
    freeContractReentry?: { waitDays: number; participationReleaseSameSeasonBan: boolean };
    renewal?: { automaticAfterSeasons: number; firstSeasonCutoff: string; automaticReleaseOn: string; formerRegisteredAnnualChoice: boolean };
  };
  postseason: { leagueSeriesRegistered: number; championshipRegistered: number };
}
