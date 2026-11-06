import type { LeagueClubData } from '../clubs';
import type { ParkLayout } from '../../league/layout';
import { NPB_CLUBS, npbClubs, npbClubName, npbOwnerName, npbParkName } from './npb-clubs';

// Stage 4 neutral fictional geometry; researched differentiated parks belong to stage 7.
export const NPB_NEUTRAL: ParkLayout = { dist: [100, 116, 122, 116, 100], wall: [3, 3, 3, 3, 3] };
export const NPB_LAYOUTS: Record<string, ParkLayout> = Object.fromEntries(NPB_CLUBS.map((c) => [c.id, { dist: [...NPB_NEUTRAL.dist], wall: [...NPB_NEUTRAL.wall] }]));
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
    zones: { north: { rain: 0.9, heat: 0.5, snow: 1 }, east: { rain: 1, heat: 1, snow: 0.1 }, west: { rain: 1.1, heat: 1.2, snow: 0.05 }, south: { rain: 1.2, heat: 1.15, snow: 0 } },
    clubZones: Object.fromEntries(NPB_CLUBS.map((c) => [c.id, c.zone])),
    cityZones: { shizuoka: 'east', niigata: 'north', kyoto: 'west', matsuyama: 'west' }, defaultZone: 'east',
  },
};
