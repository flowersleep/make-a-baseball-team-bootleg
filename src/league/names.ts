/* League-side name adapter. Locale transliteration remains in i18n/names; display language never changes a
   generated name or consumes simulation RNG. Other pools arrive with their profiles, not as KBO fallbacks. */
import { leagueProfile } from '../rules/profile';
import type { Player } from '../model/types';
export const domesticNamePool = () => leagueProfile().names.pool;
export const domesticName = (r: () => number, used: Set<string>) => leagueProfile().names.makeName(r, used);
export const eraName = (name: string, born: number, key: string, used: Set<string>) => leagueProfile().names.eraName(name, born, key, used);
export const nameDraftClass = (players: Player[], key: string) => leagueProfile().names.draftClass(players, key);
