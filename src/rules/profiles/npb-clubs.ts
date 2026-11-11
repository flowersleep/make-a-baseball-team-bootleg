import {foreignCareerEra,startYear} from '../../league/era';
import resource from '../../i18n/profiles/npb.json';
import type { Team } from '../../model/types';
import { nameLocale, type NameLocale, type Locale } from '../../i18n';

export type NpbText = Record<NameLocale, string>;
export interface NpbClub {
  id: string; league: 'central' | 'pacific'; catalogId: string;
  city: NpbText; nickname: NpbText; color: string; dome: boolean; zone: string;
}

// Nicknames retain the existing fictional overseas catalog. City names are public geography;
// colors, owners, capacity and history are fictional modeling values, documented in NPB-CATALOG-NOTES.
export const NPB_CLUBS: readonly NpbClub[] = resource.clubs as NpbClub[];
const label = (pattern: NpbText, c: NpbClub, locale: Locale) => pattern[nameLocale(locale)].replaceAll('{city}', c.city[nameLocale(locale)]).replaceAll('{nickname}', c.nickname[nameLocale(locale)]);
export const npbClubName = (c: NpbClub, locale: Locale = 'ko') => label(resource.patterns.club, c, locale);
export const npbParkName = (c: NpbClub, locale: Locale = 'ko') => label(resource.patterns.park, c, locale);
export const npbOwnerName = (c: NpbClub, locale: Locale = 'ko') => label(resource.patterns.owner, c, locale);

/** Saved team identities are canonical Korean, never the active display locale. */
export function npbClubs(): Team[] {
  return NPB_CLUBS.map((c) => ({ id: c.id, name: npbClubName(c), short: c.nickname.ko, color: c.color, region: c.city.ko,
    kind: 'existing', founded: 1950, firstTeamFrom: 1950, parent: { type: 'midsize', name: npbOwnerName(c) },
    stadium: { name: npbParkName(c), size: c.dome && (!foreignCareerEra()||startYear()>=1988) ? 'dome' : 'large', capacity: 35_000, ownership: 'longTermOperation' } }));
}
