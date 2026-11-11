import {leagueScenario} from '../content/scenarios/catalog';
import type {LeagueState} from './state';
export const careerScenario = (s:LeagueState) => s.user?.leagueScenario ? leagueScenario(s.user.leagueScenario.id) : null;
export const careerPressure = (s:LeagueState,clubId?:string) => (!clubId||clubId===s.user?.teamId) ? careerScenario(s)?.mods.fanPressure??1 : 1;
export function careerSigningBan(s:LeagueState,clubId:string,season:number):boolean {
  const def=careerScenario(s),run=s.user?.leagueScenario;
  return clubId===s.user?.teamId&&!!run&&season>=run.since&&season<run.since+(def?.mods.signingBanSeasons??0);
}
export const careerDevelopmentCap = (s:LeagueState,clubId:string,base:number) => Math.floor(base*(clubId===s.user?.teamId?careerScenario(s)?.mods.developmentRoster??1:1));
export function applyCareerBudget(s:LeagueState):void {
  const u=s.user,def=careerScenario(s);if(!u||!def)return;
  if(def.mods.payrollCap!==undefined)u.payrollBudget=u.leagueScenario!.initialPayroll;
  if(def.mods.money?.support===0)u.support=0;
}
export const careerGoalsLocked = (s:LeagueState) => !!careerScenario(s)?.medals&&s.user?.scenario?.status==='active';
