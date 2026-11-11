import { nameLocale } from '../i18n';
/** Known fictional profile biography strings only; user-edited/unknown names pass through. */
import { leagueProfile } from '../rules/profile';
import type { Player } from '../model/types';
import { getDisplayLocale as getLocale, type Locale } from '../i18n';
import data from '../i18n/profiles/npb.json';
import national from '../i18n/profiles/npb-national.json';
import { pathwayLabel } from '../league/amateur';
import { eventById } from '../league/international';
import { FICTIONAL_CATALOG, fictionalLabel, fictionalText } from '../presentation/fictional-labels';
import { npbUi } from './profile-copy';
import { npbNameLabel } from '../rules/profiles/npb-names';

export function profileBiographyText(text: string, locale: Locale = getLocale()): string {
  const label = leagueProfile().names.biographyLabel;
  if (label) return label(text, locale);
  if (!npbUi()) return text;
  const bio = data.biography;
  const labels = [bio.high, bio.college, bio.corporate, bio.note, bio.nationality,
    ...Object.values(bio.pathway), ...Object.values(bio.qualification), ...data.clubs.map((club) => club.city)];
  const exact = labels.find((row) => row.ko === text);
  if (exact) return ('es' in exact && locale === 'es' ? exact.es : exact[nameLocale(locale)]);
  for (const club of data.clubs) for (const kind of ['high', 'college', 'corporate'] as const)
    if (text === `${club.city.ko} ${bio[kind].ko}`) return `${club.city[nameLocale(locale)]}${locale === 'ja' ? '' : ' '}${bio[kind][locale]}`;
  return text;
}

export function profilePathway(p: Parameters<typeof pathwayLabel>[0]): string {
  return (npbUi() || !!leagueProfile().names.biographyLabel) && p.origin.kind !== 'foreign' ? profileBiographyText(p.origin.pathway) : pathwayLabel(p);
}

export function profileEventName(id: string, fallback: string, locale: Locale = getLocale()): string {
  if (!npbUi()) return fallback;
  const kind = eventById(id)?.kind;
  const row = kind ? national.events[kind] : undefined;
  // Stored custom titles are preserved rather than forcibly replaced by a catalog default.
  if (!row || fallback !== row.ko) return fallback;
  const catalog = FICTIONAL_CATALOG.find((entry) => entry.id === `tournament:${kind}`);
  return catalog ? fictionalLabel(catalog, locale) : fictionalText(row[locale], locale);
}

/** Short labels must be localized before the surname is removed; isolated given names are ambiguous.
 * Unknown/custom names keep the original field-label shortening rule. */
export function profileFieldName(name: string, locale: Locale = getLocale()): string {
  const short = (value: string) => value.length > 5 && value.includes(' ') ? value.split(' ').at(-1)! : value;
  const adapter = leagueProfile().names.nameLabel;
  if (adapter) { const value = adapter(name, locale); return value.length > 5 && value.includes('・') ? value.split('・').at(-1)! : short(value); }
  if (!npbUi() || name.split(' ').length !== 2) return short(name);
  const label = npbNameLabel(name, locale);
  if (label === name) return short(name);
  return name.length > 5 ? label.split(locale === 'ja' ? '・' : ' ').at(-1)! : label;
}

export const profileNationalCountry = (locale: Locale = getLocale()) => national.country[locale];
export function profileNationalText(text: string, locale: Locale = getLocale()): string {
  if (!npbUi()) return text;
  const row = [national.country, national.opponent, national.guestLeague].find((label) => label.ko === text);
  return row ? fictionalText(row[locale], locale) : text;
}

/** Use saved multilingual identity when present; edited and legacy names retain their existing path. */
export function profilePlayerName(player: Pick<Player, 'name' | 'origin'>, locale: Locale = getLocale()): string {
  return leagueProfile().names.playerLabel?.(player, locale) ?? player.name;
}
