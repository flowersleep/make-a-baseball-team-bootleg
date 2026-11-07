export type StandingTieCriterion = 'wins' | 'tiedPercentage' | 'leaguePercentage' | 'divisionPercentage' | 'previousRank';

/** Only within-league ordering is authoritative. The combined display retains a stable mixed order. */
export interface LeagueStandingsPolicy {
  byLeague: Readonly<Record<string, readonly StandingTieCriterion[]>>;
  /** Missing prior rank (first generated season/new entrant) is resolved by a reproducible saved seed. */
  missingPrevious: 'seededDraw';
}
