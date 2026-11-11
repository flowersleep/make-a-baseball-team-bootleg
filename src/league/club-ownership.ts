import {clubContentEnabled} from '../content/flags';
import type {LeagueState} from './state';
/** Club identity survives a GM transfer; there is no extra AI campus simulation. */
export function managedCityId(s:LeagueState,id:string):string|undefined{
 if(!clubContentEnabled()||!s.managedClubs)return undefined;
 if(s.user?.teamId===id)return s.user.settings.cityId;
 const pair=s.profileAssignments?.expansion;
 return s.managedClubs[id]?.operations.settings.cityId??(pair?.user.teamId===id?pair.user.cityId:pair?.companion.teamId===id?pair.companion.cityId:undefined);
}
export function independentClub(s:LeagueState,id:string):boolean{
 return clubContentEnabled()&&!!(s.user?.teamId===id?s.user.independent:s.managedClubs?.[id]?.operations.independent);
}
export function foundingCashPlan(s:LeagueState,id:string):{expansion:boolean;plan:'lean'|'standard'|'investment';first:number}|undefined{
 if(!clubContentEnabled()||!s.managedClubs)return undefined;
 const pair=s.profileAssignments?.expansion;
 const initialId=pair?.user.teamId??Object.entries(s.managedClubs).sort((a,b)=>a[1].leftIn-b[1].leftIn)[0]?.[0];
 const initial=initialId===s.user?.teamId?s.user:s.managedClubs[initialId??'']?.operations;
 const expansion=id===initialId||id===(pair?.companion.teamId??s.twelve?.teamId);
 return {expansion,plan:expansion?initial?.settings.financePlan??'standard':'standard',first:expansion?pair?.firstTeamYear??initial?.firstTeamYear??s.teams.find(t=>t.id===id)?.firstTeamFrom??-Infinity:s.teams.find(t=>t.id===id)?.firstTeamFrom??-Infinity};
}
