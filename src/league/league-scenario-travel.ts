import type {LeagueTravelPolicy,TravelCoordinates} from '../rules/travel';
import type {LeagueState} from './state';
/** Existing venue coordinates are reused when a scenario moves into that venue. */
export function careerTravelLocation(s:LeagueState,teamId:string,cityId:string|undefined,policy:LeagueTravelPolicy):TravelCoordinates|undefined {
  const site=s.profileAssignments?.expansion?.established?.find(t=>t.teamId===teamId);
  if(site&&(cityId===undefined||cityId===`club:${teamId}`))return policy.cityLocations[site.cityId];
  if(cityId==='montreal')return [45.5,-73.68333];
  const alias:Record<string,string>={sendai:'npb-p04',sapporo:'npb-p06',losAngeles:'mlb-lan'};
  return cityId&&alias[cityId]?policy.clubLocations[alias[cityId]]:undefined;
}
