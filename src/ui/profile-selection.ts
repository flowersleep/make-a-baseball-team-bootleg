import { nameLocale } from '../i18n';
import { getDisplayLocale as getLocale, type Locale } from '../i18n';
import resource from '../i18n/profiles/npb-selection.json';
import { setProfileNameLabel } from '../i18n/runtime';
import { setEra } from '../league/era';
import { availableLeagues, type LeagueId } from '../rules/profile';

export type LeagueSelection = LeagueId | 'american';
/** Only profiles explicitly enabled in this build; legacy US remains a distinct shell. */
export const selectableProfiles = (): LeagueId[] => availableLeagues();
export const selectionText = (key: keyof typeof resource, values: Record<string, string> = {}, locale: Locale = getLocale()) =>
  resource[key][locale].replace(/\{(\w+)\}/g, (token, name: string) => values[name] ?? token);

/** KBO keeps its original key; other profiles cannot reuse a KBO build in progress. */
export const profileCreationKey = (seed: string, era: number, league: LeagueId) => {
  const key = era ? `${seed}|era${era}` : seed;
  return league === 'kbo' ? key : `${league}|${key}`;
};

/** Frozen US code expects the original shared Korean context for common helpers. */
export const prepareLegacyAmericanContext = () => { setEra(null); setProfileNameLabel(null); };
