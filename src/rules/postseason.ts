export interface SeriesRules {
  wins: number;
  homes: boolean[];
  headStart?: number;
  /** At the scheduled limit, advance by wins (higher seed on equal wins), or keep playing. */
  atLimit: 'higherSeed' | 'extend';
  /** Games after this number must produce a winner even if ordinary postseason games allow ties. */
  decisiveAfter?: number;
}

export type ProfilePostseason =
  | { style: 'legacy' }
  | { style: 'climax'; first: SeriesRules; leagueFinal: SeriesRules; final: SeriesRules; roundRestDays: number; finalRestDays: number }
  | { style: 'mlb12'; wildcard: SeriesRules; division: SeriesRules; leagueFinal: SeriesRules; final: SeriesRules; roundRestDays: number; finalRestDays: number };
