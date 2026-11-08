import resource from '../../i18n/profiles/npb.json';
import type { City } from '../../club/cities';
import type { NameLocale } from '../../i18n';

export const NPB_CITY_LABELS = resource.cities as Record<string, { name: Record<NameLocale, string>; stadium: Record<NameLocale, string> }>;
export const NPB_CITY_NAMES: Record<string, Record<NameLocale, string>> = Object.fromEntries(Object.entries(NPB_CITY_LABELS).map(([id, row]) => [id, row.name]));
/** Approximate game-market inputs, not a current population census or real stadium inventory. */
export const NPB_CITIES: City[] = Object.entries(NPB_CITY_NAMES).map(([id, names], i) => ({ id, name: names.ko, province: names.ko,
  population: [700_000, 800_000, 1_450_000, 500_000][i]!, market: [65, 65, 75, 55][i]!,
  stadium: { name: NPB_CITY_LABELS[id]!.stadium.ko, seats: 35_000, real: false }, competition: '', note: '' }));
