import { getDisplayLocale as getLocale, type Locale } from '../i18n';
import type { OverseasEntryContract } from '../model/types';
import type { OverseasClub } from '../league/overseas-clubs';
import { overseasClubLabel } from '../presentation/fictional-labels';
import { npbText } from './profile-copy';

/** Read only the saved catalog and entry snapshot; never generate a display catalog from RNG. */
export function profileOverseasClub(clubId: string | undefined, fallback: string,
  entry: OverseasEntryContract | undefined, clubs: readonly OverseasClub[] = [], locale: Locale = getLocale()): string {
  const club = clubId ? clubs.find((row) => row.id === clubId) : undefined;
  if (club) return overseasClubLabel(club.id, club.names, club.legacyDisplayId, locale);
  if (entry && (!clubId || clubId === entry.clubId)) return overseasClubLabel(entry.clubId, entry.clubNames, undefined, locale);
  return fallback;
}
const dollars = (amount: number) => new Intl.NumberFormat(getLocale() === 'ja' ? 'ja-JP' : getLocale() === 'ko' ? 'ko-KR' : 'en-US',
  { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount);
export function overseasEntrySummary(entry: OverseasEntryContract, clubs: readonly OverseasClub[] = []): string {
  const club = profileOverseasClub(entry.clubId, entry.clubNames.ko, entry, clubs);
  return entry.kind === 'minor' ? npbText('minorEntry', { club, bonus: dollars(entry.bonusUSD), term: entry.initialTermSeasons })
    : npbText('majorEntry', { club, years: entry.guaranteedYears, total: dollars(entry.guaranteedUSD) });
}
export function overseasEntryDetail(entry: OverseasEntryContract): string | null {
  return entry.kind === 'minor' ? npbText('minorEntryDetail', { date: entry.signedOn, fee: dollars(entry.releaseFeeUSD) }) : null;
}
