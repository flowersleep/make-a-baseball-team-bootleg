import type { ProfilePostseason } from '../postseason';

/** Four division winners + two wild cards per league under CONTINUE 3-3.
 * Calendar gaps use the existing game template; home sequences retain 3, 2-2-1 and 2-3-2. */
export const MLB_POSTSEASON: ProfilePostseason = {
  style: 'mlb12',
  wildcard: { wins: 2, homes: [true, true, true], atLimit: 'extend', restAfterGames: [] },
  division: { wins: 3, homes: [true, true, false, false, true], atLimit: 'extend', restAfterGames: [2, 4] },
  leagueFinal: { wins: 4, homes: [true, true, false, false, false, true, true], atLimit: 'extend', restAfterGames: [2, 5] },
  final: { wins: 4, homes: [true, true, false, false, false, true, true], atLimit: 'extend', restAfterGames: [2, 5] },
  roundRestDays: 1,
  finalRestDays: 2,
};
