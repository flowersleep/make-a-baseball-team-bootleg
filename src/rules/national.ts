import type { EventKind, Finish, InternationalEvent } from '../league/international';
import type { LeagueNames } from './names';

/** Optional national-team identity and competition model. The legacy Korean path stays absent-policy. */
export interface LeagueNationalPolicy {
  countryId: string;
  countryName: string;
  nationality: string;
  events: (event: InternationalEvent) => InternationalEvent | null;
  odds: Record<EventKind, [Finish, number][]>;
  crowd: Record<EventKind, Partial<Record<Finish, number>>>;
  opponent: { replaceCountry: string; countryName: string; names: LeagueNames };
  playerEligible?: (player: import('../model/types').Player, context: { kind: EventKind; onMajorReserve: boolean }) => boolean;
  asia?: { homeLeague: string; replaceGuest: 'npb' | 'cpbl' | 'abl'; guestLeague: string; guestLabel: string; guestClubs: () => string[]; strength: number; names: LeagueNames };
}
