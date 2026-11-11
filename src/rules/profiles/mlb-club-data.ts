import type { LeagueClubData } from '../clubs';
import { MLB_CLUBS, mlbClubs, mlbClubName, mlbOwnerName, mlbParkName } from './mlb-clubs';
import { mlbParkLayouts, mlbNeutralParkLayout } from './mlb-parks';
import { MLB_CLIMATE_DATA } from './mlb-weather';

/** Neutral financial/attendance assumptions are distinct from sourced geography and historical divisions. */
export const MLB_CLUB_DATA: LeagueClubData = {
  lineage: () => mlbClubs().map((team) => ({ id: team.id, founded: team.founded, firstTeam: team.firstTeamFrom!, eras: [{
    from: team.founded, name: team.name, short: team.short, company: team.parent.name, parent: team.parent.type, city: team.region, region: team.region,
  }] })),
  historicParks: () => ({}), parkFactor: () => 1,
  fictionalLabels: () => Object.fromEntries(MLB_CLUBS.map((club) => [club.id, { name: mlbClubName(club), short: club.nickname.ko, color: club.color, company: mlbOwnerName(club), stadium: mlbParkName(club) }])),
  allStarFirstSide: MLB_CLUBS.filter((club) => club.league === 'al').map((club) => club.id),
  // No extra rivalry attendance modifiers are inferred from geographical proximity.
  naturalRivals: [],
  attendance: { popularity: Object.fromEntries(MLB_CLUBS.map((club) => [club.id, 20_000])), boom: {}, historicBoom: {}, sponsor: () => undefined },
  layouts: mlbParkLayouts, neutralLayout: mlbNeutralParkLayout, weather: MLB_CLIMATE_DATA,
};
