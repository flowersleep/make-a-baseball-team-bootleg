import type { LeagueClubData } from '../clubs';
import { NPB_LAYOUTS, NPB_NEUTRAL } from './npb-parks';
import { NPB_CLIMATES, NPB_CITY_ZONES, NPB_CLUB_ZONES, NPB_DOME_CLUBS } from './npb-weather';
export { NPB_LAYOUTS, NPB_NEUTRAL } from './npb-parks';
import { NPB_CLUBS, npbClubs, npbClubName, npbOwnerName, npbParkName } from './npb-clubs';

export const NPB_CLUB_DATA: LeagueClubData = {
  lineage: () => npbClubs().map((t) => ({ id: t.id, founded: t.founded, firstTeam: t.firstTeamFrom!, eras: [{ from: t.founded, name: t.name, short: t.short, company: t.parent.name, parent: t.parent.type, city: t.region, region: t.region }] })),
  historicParks: () => ({}),
  parkFactor: () => 1,
  fictionalLabels: () => Object.fromEntries(NPB_CLUBS.map((c) => [c.id, { name: npbClubName(c), short: c.nickname.ko, color: c.color, company: npbOwnerName(c), stadium: npbParkName(c) }])),
  allStarFirstSide: NPB_CLUBS.filter((c) => c.league === 'central').map((c) => c.id),
  naturalRivals: [['npb-c01', 'npb-c05'], ['npb-c02', 'npb-p02'], ['npb-c03', 'npb-c04'], ['npb-c06', 'npb-p05'], ['npb-p01', 'npb-p03'], ['npb-p04', 'npb-p06']],
  attendance: { popularity: Object.fromEntries(NPB_CLUBS.map((c) => [c.id, 28_000])), boom: {}, historicBoom: {}, sponsor: () => undefined },
  layouts: () => NPB_LAYOUTS, neutralLayout: () => NPB_NEUTRAL,
  weather: {
    zones: NPB_CLIMATES, clubZones: NPB_CLUB_ZONES, cityZones: NPB_CITY_ZONES,
    defaultZone: 'east', domeClubIds: NPB_DOME_CLUBS,
  },
};
