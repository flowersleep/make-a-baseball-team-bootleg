export interface SeriesRules {
  wins: number;
  homes: boolean[];
  headStart?: number;
  /** At the scheduled limit, advance by wins (higher seed on equal wins), or keep playing. */
  atLimit: 'higherSeed' | 'extend';
  /** Games after this number must produce a winner even if ordinary postseason games allow ties. */
  decisiveAfter?: number;
  /** End when the higher seed can no longer finish behind, even with games still scheduled. */
  clinchWhenCannotPass?: boolean;
  /** At the last permitted inning, a draw that clinches for the home higher seed ends the game. */
  homeTieClinches?: boolean;
  /** One-based game numbers followed by one travel day. Empty means consecutive dates. */
  restAfterGames?: number[];
}

export type ProfilePostseason =
  | { style: 'legacy' }
  | { style: 'climax'; leagueChampionsOnly?: true; first: SeriesRules; leagueFinal: SeriesRules; final: SeriesRules; roundRestDays: number; finalRestDays: number;
      enhancedLeagueFinal?: { gamesBehindAtLeast: number; challengerPercentageBelow: number; series: SeriesRules };
      /** League hosting games 1/2/6/7, independent of the two champions' records. */
      finalFirstHomeLeague?: { even: string; odd: string } }
  | { style: 'mlb12'; leagueChampionsOnly?: true; wildcard: SeriesRules; division: SeriesRules; leagueFinal: SeriesRules; final: SeriesRules; roundRestDays: number; finalRestDays: number };
