/** US rules use their own identifiers and USD accounting. No KBO roster or won fields. */
export type USLeague = 'A' | 'B';
export type USDivision = 'east' | 'central' | 'west';
export type MinorLevel = 'AAA' | 'AA' | 'High-A' | 'A' | 'Rookie';
export type LocalizedName = { ko: string; en: string; ja: string };
export interface USClub { id: string; league: USLeague; division: USDivision }
export interface USFixture { id: string; round: number; home: string; away: string }
export type USRound = USFixture[];
export const MINOR_LEVELS: MinorLevel[] = ['AAA', 'AA', 'High-A', 'A', 'Rookie'];

export type USRuleErrorCode = 'clubs' | 'draftState' | 'draftProtection' | 'draftPick' | 'roster' | 'contract' | 'calendar';
/** Error codes cross the simulation/UI boundary; their messages are localized at display time. */
export class USRuleError extends Error {
  constructor(readonly code: USRuleErrorCode) { super(`US_RULE:${code}`); this.name = 'USRuleError'; }
}
