import { leagueProfile } from '../rules/profile';
/* The ten existing clubs' lineage, 1982 on (1.9.4, the 1.9 plan's C; docs/RULES.md §14 with its sources): each
   club's name, short name, owner and home by season, and the year it was founded and first played on the first
   team. For a league that plays the KBO's history (the 1982 legacy start, 1.9.5); other games keep today's names.

   A club that was dissolved and founded again (현대 → 히어로즈 2008, 쌍방울 → SK 2000) is kept as one id that changed
   hands, its players carried over; the KBO's records do not join them (RULES.md §14). */
import type { ParentCompanyType } from '../club/types';
import type { TeamId } from '../model/types';

/** A club's name and owner from a season on. */
export interface ClubEra {
  from: number;
  name: string;
  short: string;
  company: string;
  parent: ParentCompanyType;
  /** The home city, and the area the club drafts from and calls home (the team's `region`). */
  city: string;
  region: string;
}

export interface Lineage {
  id: TeamId;
  /** Founded (and first in the futures, when there was a second team), and first on the first team. */
  founded: number;
  firstTeam: number;
  eras: ClubEra[];
}

/** Original KBO catalogue for the KBO-only legacy scenario and fixtures. */
export { KBO_LINEAGE as LINEAGE, KBO_HISTORIC_PARKS as PARKS } from '../rules/profiles/kbo-lineage';

export const lineageOf = (id: TeamId) => leagueProfile().clubData.lineage().find((l) => l.id === id);

/** A club's name and owner in `year`, or null before it was founded (or for a club with no lineage). */
export function clubIn(id: TeamId, year: number): ClubEra | null {
  const l = lineageOf(id);
  if (!l || year < l.founded) return null;
  let out = l.eras[0]!;
  for (const e of l.eras) if (year >= e.from) out = e;
  return out;
}

/** The existing clubs on the first team in `year`. */
export const firstTeamClubsIn = (year: number): TeamId[] => leagueProfile().clubData.lineage().filter((l) => year >= l.firstTeam).map((l) => l.id);

/** The existing clubs founded in `year` (they join the futures, or the league, that year). */
export const foundedIn = (year: number): TeamId[] => leagueProfile().clubData.lineage().filter((l) => l.founded === year).map((l) => l.id);

/** 1.9.7 (the user's request): a club's home ballpark from a season on — the name, the seats then and its run factor;
    `null` for the park the club plays in today (clubs.ts). Seats of the old parks are rough figures, the run factors
    game estimates (small old parks gave up more runs: RULES.md §14). */
export interface ParkEra {
  from: number;
  park: { name: string; seats: number; factor: number } | null;
}

/** The club's ballpark in `year` (null: today's). */
export function parkIn(id: TeamId, year: number): ParkEra['park'] {
  const eras = leagueProfile().clubData.historicParks()[id];
  if (!eras) return null;
  let out: ParkEra['park'] = eras[0]!.park;
  for (const e of eras) if (year >= e.from) out = e.park;
  return out;
}
