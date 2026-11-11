import geography from './mlb-geography.json';
import {MLB_BASE_LEAGUES,type MlbLeagueId} from './mlb-clubs';
import {createMlbAlignment,mlbDistanceMetres,mlbGeographicGroups,type MlbPoint} from './mlb-alignment';
import type {FoundingAssignmentRequest,ProfileClubAssignments} from '../founding';

export const MLB_CAREER_AI=['career-al','career-nl'] as const;
// Québec Commission de toponymie, Montréal census division, no_seq=436302.
// A city reference point, not a claim about an unbuilt stadium's location.
const montreal={id:'montreal',latitude:45.5,longitude:-73.68333};
const points=[...geography.cities,montreal];
const point=(id:string)=>{const p=points.find(c=>c.id===id);if(!p)throw Error('Unknown scenario city');return p;};

/** A: retain two leagues. Establish two AI clubs, then add the user's expansion pair.
 * Exact four-club geographic partition for the first sixteen; each newcomer joins its
 * nearest division, making 5/4/4/4 without recomputing the earlier 32-club arrangement. */
export function mlbCareerAlignment(request:FoundingAssignmentRequest):ProfileClubAssignments {
  const {cityId,seed,firstTeamYear,userId,companionId}=request;
  const ordinary=createMlbAlignment({userCityId:cityId==='montreal'?'nashville':cityId,seed,firstTeamYear,userTeamId:userId,aiTeamId:companionId});
  const userLeague:MlbLeagueId=ordinary.user.league,otherLeague:MlbLeagueId=userLeague==='al'?'nl':'al';
  const companionCity=ordinary.companion.cityId;
  const available=geography.cities.filter(c=>c.id!==cityId&&c.id!==companionCity).sort((a,b)=>a.id.localeCompare(b.id));
  if(available.length<2)throw Error('Two distinct established AI cities required');
  const established=MLB_CAREER_AI.map((teamId,i)=>({teamId,cityId:available[i]!.id,league:i===0?'al':'nl'}));
  const leagues:Record<string,string>={...MLB_BASE_LEAGUES,[userId]:userLeague,[companionId]:otherLeague};
  const divisions:Record<string,string>={},objectiveMetres:Record<string,number>={};
  for(const site of established)leagues[site.teamId]=site.league;
  for(const league of ['al','nl'] as const){
    const site=established.find(t=>t.league===league)!;
    const pool:MlbPoint[]=[...geography.clubs.filter(c=>leagues[c.id]===league),{...point(site.cityId),id:site.teamId}];
    const result=mlbGeographicGroups(pool);
    const incoming=league===userLeague?{...point(cityId),id:userId}:{...point(companionCity),id:companionId};
    const extra=result.groups.map((group,index)=>({index,distance:group.reduce((sum,id)=>sum+mlbDistanceMetres(incoming,pool.find(p=>p.id===id)!),0)})).sort((a,b)=>a.distance-b.distance||a.index-b.index)[0]!;
    result.groups[extra.index]!.push(incoming.id);
    result.groups.forEach((group,index)=>group.forEach(id=>divisions[id]=`${league}-${index+1}`));
    objectiveMetres[league]=result.objectiveMetres+extra.distance;
  }
  return {leagues,divisions,farms:Object.fromEntries(Object.entries(leagues).map(([id,league])=>[id,league==='al'?'aaa-a':'aaa-b'])),
    expansion:{version:'mlb-career-34-v1',firstTeamYear,user:{teamId:userId,cityId,league:userLeague},companion:{teamId:companionId,cityId:companionCity,league:otherLeague},established,objectiveMetres}};
}
