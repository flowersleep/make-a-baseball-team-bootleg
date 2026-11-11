import { nameLocale, type NameLocale } from '../../i18n';
import resource from '../../i18n/profiles/mlb-catalog.json';
import type { City } from '../../club/cities';
import type { Locale } from '../../i18n';
import type { MlbText } from './mlb-clubs';

export type MlbCityId = 'portland' | 'nashville' | 'charlotte' | 'salt-lake-city';
export const MLB_CITY_LABELS: Readonly<Record<string, { name: MlbText; province: MlbText; stadium: MlbText }>> = Object.freeze(Object.fromEntries(resource.cities.map((city) => [city.id, {
  name: Object.freeze({ ...city.name }), province: Object.freeze({ ...city.province }),
  stadium: Object.freeze(Object.fromEntries((['ko', 'en', 'ja'] as const).map((locale) => [locale, resource.patterns.park[nameLocale(locale)].replace('{city}', city.name[nameLocale(locale)])])) as Record<NameLocale, string>),
}])));
export const MLB_CITY_NAMES: Readonly<Record<string, MlbText>> = Object.freeze(Object.fromEntries(Object.entries(MLB_CITY_LABELS).map(([id, row]) => [id, row.name])));
/** User-approved four founding locations. Population/market are explicitly labeled game inputs. */
export const MLB_CITIES: readonly City[] = Object.freeze(resource.cities.map((city) => ({ id: city.id, name: city.name.ko, province: city.province.ko,
  population: city.populationModel, market: city.market, stadium: { name: MLB_CITY_LABELS[city.id]!.stadium.ko, seats: 35_000, real: false },
  competition: '', note: resource.cityModelNote.ko })));
export function mlbCities(): City[] {
  return MLB_CITIES.map((city) => ({ ...city, stadium: { ...city.stadium } }));
}
