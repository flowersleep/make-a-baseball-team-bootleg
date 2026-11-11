import { nameLocale, type NameLocale } from '../../i18n';
import resource from '../../i18n/profiles/mlb-catalog.json';
import type { Locale } from '../../i18n';
import type { Team } from '../../model/types';
import { mlbParkHasRoof } from './mlb-parks';

export type MlbText = Readonly<Record<NameLocale, string>>;
export type MlbLeagueId = 'al' | 'nl';
export type MlbHistoryDivision = 'east' | 'central' | 'west';
export interface MlbClub {
  id: string; sourceId: string; officialId: number; league: MlbLeagueId;
  historyDivision: MlbHistoryDivision; city: MlbText; nickname: MlbText; color: string; catalogId?: string;
}

/** Existing fictional nicknames are retained. Geographic labels are public facts; branding is fictional. */
export const MLB_CLUBS: readonly Readonly<MlbClub>[] = Object.freeze((resource.clubs as MlbClub[]).map((club) =>
  Object.freeze({ ...club, city: Object.freeze({ ...club.city }), nickname: Object.freeze({ ...club.nickname }) })));
export const MLB_BASE_IDS: readonly string[] = Object.freeze(MLB_CLUBS.map((club) => club.id));
export const MLB_BASE_LEAGUES: Readonly<Record<string, MlbLeagueId>> = Object.freeze(Object.fromEntries(MLB_CLUBS.map((club) => [club.id, club.league])));
export const MLB_BASE_DIVISIONS: Readonly<Record<string, string>> = Object.freeze(Object.fromEntries(MLB_CLUBS.map((club) => [club.id, `${club.league}-${club.historyDivision}`])));
const label = (pattern: MlbText, club: MlbClub, locale: Locale) => pattern[nameLocale(locale)].replaceAll('{city}', club.city[nameLocale(locale)]).replaceAll('{nickname}', club.nickname[nameLocale(locale)]);
export const mlbClubName = (club: MlbClub, locale: Locale = 'ko') => label(resource.patterns.club, club, locale);
export const mlbParkName = (club: MlbClub, locale: Locale = 'ko') => label(resource.patterns.park, club, locale);
export const mlbOwnerName = (club: MlbClub, locale: Locale = 'ko') => label(resource.patterns.owner, club, locale);

/** Canonical Korean save labels are independent of UI locale. 1901 is the fixed-catalogue
 * model start, not a claim that every modern franchise existed then. Capacity/owners are game inputs. */
export function mlbClubs(): Team[] {
  return MLB_CLUBS.map((club) => ({ id: club.id, name: mlbClubName(club), short: club.nickname.ko, color: club.color, region: club.city.ko,
    kind: 'existing', founded: 1901, firstTeamFrom: 1901, parent: { type: 'midsize', name: mlbOwnerName(club) },
    stadium: { name: mlbParkName(club), size: mlbParkHasRoof(club.id) ? 'dome' : 'large', capacity: 35_000, ownership: 'longTermOperation' } }));
}
