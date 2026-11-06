/** Pitch-call mode for a profile with a fixed rule basis. No override keeps the legacy calendar/board path. */
export interface LeagueUmpiringPolicy {
  /** 0: human umpire; 1: challenges; 2: full ABS. Framing uses the original engine's existing weights. */
  readonly absLevel: 0 | 1 | 2;
}
