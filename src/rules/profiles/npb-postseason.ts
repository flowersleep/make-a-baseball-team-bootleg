import type { ProfilePostseason, SeriesRules } from '../postseason';

const climax = (games: number, wins: number, headStart = 0): SeriesRules => ({
  wins, headStart, homes: Array<boolean>(games).fill(true), atLimit: 'higherSeed',
  clinchWhenCannotPass: true, homeTieClinches: true, restAfterGames: [],
});

/** 2026-08-24 official CS update; final-series venue/extra-inning rules are separate.
 * The ordinary round gaps and repeating odd/even calendar are the documented game template. */
export const NPB_POSTSEASON: Extract<ProfilePostseason, { style: 'climax' }> = {
  style: 'climax',
  first: climax(3, 2),
  leagueFinal: climax(6, 4, 1),
  enhancedLeagueFinal: { gamesBehindAtLeast: 10, challengerPercentageBelow: 0.5, series: climax(7, 5, 2) },
  final: {
    wins: 4, homes: [true, true, false, false, false, true, true, true, false],
    atLimit: 'extend', decisiveAfter: 7, restAfterGames: [2, 5, 8],
    // Official venue instructions stop at game 9. Later games retain game 9's venue (game assumption).
  },
  finalFirstHomeLeague: { even: 'central', odd: 'pacific' },
  roundRestDays: 1,
  finalRestDays: 2,
};
