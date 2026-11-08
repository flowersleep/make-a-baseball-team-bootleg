import data from '../rules/data/overseas-clubs.json';
import { hashUnit } from '../draftroom';
import { getLocale, nameLocale, type NameLocale, type Locale } from '../i18n';

export interface OverseasClub {
  id: string;
  names: Record<NameLocale, string>;
  poolClass: 'ordinary' | 'A' | 'B';
  legacyDisplayId?: string;
}
/** Stable identities copied from the existing city catalog; never import the frozen US game loop.
 * 2026 pool class refers to the preceding draft, not the current draft's A/B classification. */
export function createOverseasClubs(seed: string): OverseasClub[] {
  const used = new Set(data.clubs.flatMap((club) => club.defaults ? [club.defaults.en] : []));
  const prohibited = new Set(['Atlanta Falcons', 'Los Angeles Sparks', 'Chicago Wolves']);
  return data.clubs.map((club) => {
    let names: Record<NameLocale, string>;
    if (club.defaults) names = { ...club.defaults };
    else {
      const choices = data.nicknames.map(([ko, en, ja]) => ({ ko: `${club.city.ko} ${ko}`, en: `${club.city.en} ${en}`, ja: `${club.city.ja}・${ja}` }))
        .filter((name) => !used.has(name.en) && !prohibited.has(name.en));
      if (!choices.length) throw new Error('Overseas nickname catalog is exhausted');
      names = choices[Math.floor(hashUnit(`${seed}|overseas-name|${club.id}`) * choices.length)]!;
    }
    used.add(names.en);
    return { id: club.id, names, poolClass: club.poolClass as OverseasClub['poolClass'], ...(club.legacyDisplayId ? { legacyDisplayId: club.legacyDisplayId } : {}) };
  });
}
export const overseasClubName = (club: OverseasClub, locale: Locale = getLocale()) => club.names[nameLocale(locale)];
