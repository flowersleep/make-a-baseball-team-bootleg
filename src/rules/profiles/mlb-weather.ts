import type { LeagueClubData, Climate } from '../clubs';
import type { LeagueWeatherPolicy } from '../weather';
import { MLB_DOME_CLUBS } from './mlb-parks';

/** Geographic display metadata only. These neutral multipliers are game placeholders,
 * not observations, forecasts, or measured cancellation probabilities. */
export const MLB_CLIMATES: Readonly<Record<string, Climate>> = Object.freeze(Object.fromEntries(
  ['pacific', 'mountain', 'central', 'northeast', 'southeast', 'south'].map((zone) =>
    [zone, Object.freeze({ rain: 1, heat: 1, snow: 1 })]),
));
export const MLB_CLUB_ZONES: Readonly<Record<string, string>> = Object.freeze({
  'mlb-bal': 'northeast', 'mlb-bos': 'northeast', 'mlb-nya': 'northeast', 'mlb-tb': 'southeast', 'mlb-tor': 'northeast',
  'mlb-cha': 'central', 'mlb-cle': 'central', 'mlb-det': 'central', 'mlb-kc': 'central', 'mlb-min': 'central',
  'mlb-hou': 'south', 'mlb-laa': 'pacific', 'mlb-sac': 'pacific', 'mlb-sea': 'pacific', 'mlb-tex': 'south',
  'mlb-atl': 'southeast', 'mlb-mia': 'southeast', 'mlb-nyn': 'northeast', 'mlb-phi': 'northeast', 'mlb-was': 'northeast',
  'mlb-chn': 'central', 'mlb-cin': 'central', 'mlb-mil': 'central', 'mlb-pit': 'northeast', 'mlb-stl': 'central',
  'mlb-ari': 'mountain', 'mlb-col': 'mountain', 'mlb-lan': 'pacific', 'mlb-sd': 'pacific', 'mlb-sf': 'pacific',
});
export const MLB_CITY_ZONES: Readonly<Record<string, string>> = Object.freeze({
  portland: 'pacific', nashville: 'central', charlotte: 'southeast', 'salt-lake-city': 'mountain',
});
export const MLB_CLIMATE_DATA: LeagueClubData['weather'] = Object.freeze({
  zones: MLB_CLIMATES, clubZones: MLB_CLUB_ZONES, cityZones: MLB_CITY_ZONES,
  defaultZone: 'central', domeClubIds: MLB_DOME_CLUBS,
});
/** The approved initial-schedule path does not simulate weather postponements or damage.
 * No Korean/Japanese weather constants are inherited. A future weather system needs its own policy. */
export const MLB_WEATHER: LeagueWeatherPolicy | null = null;
