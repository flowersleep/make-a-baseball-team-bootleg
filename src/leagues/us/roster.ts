import { USRuleError } from './types';
import {validUSMajorInjuredList,type USMajorInjuredList} from './injured-lists';

export type USRole = 'position'|'pitcher'|'twoWay';
export interface USRosterPlayer {
  id:string; role:USRole; on40:boolean; active:boolean;
  majorIL:null|USMajorInjuredList;
}
export interface OptionFacts {
  role:USRole; on40:boolean; active:boolean; injured:boolean;
  majorServiceDays:number; consents:boolean;
  optionYearsUsed:number; optionYearChargedThisSeason:boolean;
  fullProfessionalSeasons:number; assignmentsThisSeason:number;
}
export function activeLimits(september: boolean, postseason: boolean) {
  return september&&!postseason?{minimum:28,maximum:28,pitchers:14}:{minimum:25,maximum:26,pitchers:13};
}
/** Validate before committing a roster or starting a game. Two-way status must be earned upstream. */
export function checkMajorRoster(players: readonly USRosterPlayer[], september: boolean, postseason: boolean): boolean {
  if(new Set(players.map(p=>p.id)).size!==players.length)return false;
  const cap=activeLimits(september,postseason),active=players.filter(p=>p.active);
  if(active.length<cap.minimum||active.length>cap.maximum||active.filter(p=>p.role==='pitcher').length>cap.pitchers)return false;
  if(players.filter(p=>p.on40).length>40)return false;
  return !players.some(p=>!p.id || !['position','pitcher','twoWay'].includes(p.role) || typeof p.active!=='boolean' || typeof p.on40!=='boolean' || (p.active&&(!p.on40||!!p.majorIL)) || (p.majorIL!==null&&!validUSMajorInjuredList(p.role,p.majorIL)) || (p.majorIL?.days===60&&p.on40) || (p.majorIL&&p.majorIL.days!==60&&!p.on40));
}
export function fullProfessionalSeason(activeDays: number, injuredDays: number): boolean {
  if(!Number.isSafeInteger(activeDays)||activeDays<0||!Number.isSafeInteger(injuredDays)||injuredDays<0)throw new USRuleError('roster');
  return activeDays>=90||(activeDays>=30&&activeDays+injuredDays>=90);
}
export function optionEligibility(p: OptionFacts): 'allowed'|'notActive'|'consent'|'waivers' {
  for(const n of [p.majorServiceDays,p.optionYearsUsed,p.fullProfessionalSeasons,p.assignmentsThisSeason])if(!Number.isSafeInteger(n)||n<0)throw new USRuleError('roster');
  if(!p.on40||!p.active||p.injured)return 'notActive';
  if(p.majorServiceDays>=5*172&&!p.consents)return 'consent';
  const allowance=p.fullProfessionalSeasons<5?4:3;
  if(p.assignmentsThisSeason>=5||(!p.optionYearChargedThisSeason&&p.optionYearsUsed>=allowance))return 'waivers';
  return 'allowed';
}
export function recallEligible(role: USRole, daysInMinors: number, exception: 'none'|'injuryReplacement'|'doubleheader') {
  if(!Number.isSafeInteger(daysInMinors)||daysInMinors<0||!['position','pitcher','twoWay'].includes(role)||!['none','injuryReplacement','doubleheader'].includes(exception))throw new USRuleError('roster');
  return exception!=='none'||daysInMinors>=(role==='position'?10:15);
}
export function optionSeasonResult(daysOptioned: number) {
  if(!Number.isSafeInteger(daysOptioned)||daysOptioned<0)throw new USRuleError('roster');
  return {optionYearUsed:daysOptioned>=20,serviceCredit:daysOptioned<20?daysOptioned:0};
}
