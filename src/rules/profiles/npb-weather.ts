import type { Climate } from '../clubs';
import type { LeagueWeatherPolicy } from '../weather';
import { NPB_CLUBS } from './npb-clubs';

/** Game assumptions, not official cancellation statistics. JMA 1991-2020 normals were
 * inspected as seasonal context; rainfall millimetres are NOT converted to these probabilities.
 * See the Stage 7 RULES addition for each source and each unverified model value. */
export const NPB_CLIMATES: Readonly<Record<string, Climate>> = {
  north: { rain: 0.9, heat: 0.5, snow: 1 }, east: { rain: 1, heat: 1, snow: 0.1 },
  west: { rain: 1.1, heat: 1.2, snow: 0.05 }, south: { rain: 1.2, heat: 1.15, snow: 0 },
};
export const NPB_CITY_ZONES: Readonly<Record<string, string>> = {
  shizuoka: 'east', niigata: 'north', kyoto: 'west', matsuyama: 'west',
};
export const NPB_CLUB_ZONES: Readonly<Record<string, string>> = Object.fromEntries(NPB_CLUBS.map((club) => [club.id, club.zone]));
export const NPB_DOME_CLUBS: readonly string[] = NPB_CLUBS.filter((club) => club.dome).map((club) => club.id);

/** Explicit independent Japanese-profile model. No Korean profile imports or numeric fallback. */
export const NPB_WEATHER: LeagueWeatherPolicy = {
  cancellations: {
    rain: { 3: 0.025, 4: 0.035, 5: 0.045, 6: 0.075, 7: 0.060, 8: 0.035, 9: 0.065, 10: 0.035, 11: 0.020 },
    heat: { 6: 0.002, 7: 0.010, 8: 0.014, 9: 0.004 },
    snow: { 3: 0.015, 4: 0.003, 10: 0.002, 11: 0.012 },
    maxPostponed: 2,
  },
  rainDuring: { share: 0.3, from: 2, to: 9 },
  // Retained original recovery model, explicitly a game assumption, not official NPB scheduling.
  doubleheader: { offMonths: [7, 8], withinDays: 2 },
  makeup: { freeWeekday: 1, freeWeekdayFrom: '09-01' },
  typhoon: {
    months: [7, 8, 9, 10], perDay: 0.012,
    path: { north: 0.12, east: 0.45, west: 0.65, south: 0.80 },
    minimumDays: 1, maximumDays: 3, damage: 0.35,
    // 50-150 million JPY, rounded to 1 million JPY; partial repair, not a real loss estimate.
    repair: [5000, 15_000], repairStep: 100,
  },
  dome: { detection: 'explicit-size-or-profile', beforeDamageDraw: true },
  repairNotice: 'native-currency',
};
