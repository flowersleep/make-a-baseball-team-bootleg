import {ageOn} from '../../model/player';
import {validISODate} from './calendar';
import {USRuleError,type MinorLevel} from './types';

/** MLBPA Minor CBA III(A), VII. Rules and dollar rates are frozen at the approved 2026 baseline. */
export const MINOR_WEEKLY_USD_2026:Record<MinorLevel,number>={AAA:1250,AA:1040,'High-A':935,A:885,Rookie:710};
export const TRAINING_WEEKLY_USD_2026={spring:660,onSite:660,offSite:260,deadPeriod:0} as const;
export function firstMinorContractTerm(birthday:string,signingDate:string):6|7 {
  if(!validISODate(birthday)||!validISODate(signingDate)||birthday>=signingDate)throw new USRuleError('contract');
  const year=Number(signingDate.slice(0,4))-(signingDate.slice(5)<='06-04'?1:0);
  return ageOn(birthday,`${year}-06-05`)>=19?6:7;
}
/** Non-first-year minor contracts cannot exceed two championship seasons. */
export function validReturningMinorTerm(seasons:number):boolean {return seasons===1||seasons===2;}
export function creditMinorContractSeason(input:{minorActiveDays:number;minorInjuredDays:number;minorDevelopmentDays:number;restrictedForRefusalDays:number;entireSeasonMajorList:boolean}):boolean {
  if([input.minorActiveDays,input.minorInjuredDays,input.minorDevelopmentDays,input.restrictedForRefusalDays].some(n=>!Number.isSafeInteger(n)||n<0)||typeof input.entireSeasonMajorList!=='boolean')throw new USRuleError('contract');
  return !input.entireSeasonMajorList&&input.restrictedForRefusalDays<14&&input.minorActiveDays+input.minorInjuredDays+input.minorDevelopmentDays>0;
}
/** Original major CBA VI(A): one recorded service day or a later contract for another season raises the minor minimum. */
export function fortyManMinorMinimum(hasMajorService:boolean,subsequentMajorContract:boolean):number {
  return hasMajorService||subsequentMajorContract?127100:63600;
}
export type MinorPaidPeriod={kind:'championship';level:MinorLevel;days:number}|{kind:keyof typeof TRAINING_WEEKLY_USD_2026;days:number};
/** Salary accrual from recorded assignments, rounded once at payment. No guessed training dates or 52-week annualization. */
export function minorSalaryAccrual(periods:readonly MinorPaidPeriod[]):{usd:number;days:number} {
  let seventhsOfDollar=0,days=0;
  for(const period of periods){
    if(!Number.isSafeInteger(period.days)||period.days<0)throw new USRuleError('contract');
    const weekly=period.kind==='championship'?MINOR_WEEKLY_USD_2026[period.level]:TRAINING_WEEKLY_USD_2026[period.kind];
    if(weekly===undefined)throw new USRuleError('contract');
    seventhsOfDollar+=weekly*period.days;days+=period.days;
  }
  return {usd:Math.round(seventhsOfDollar/7*100)/100,days};
}

export type MinorDatedPaidPeriod={from:string;through:string}&({kind:'championship';level:MinorLevel}|{kind:keyof typeof TRAINING_WEEKLY_USD_2026});
/** Actual dated assignments, clipped to the first signing date. The entry template never
 * credits pay for the portion of spring/training/season time before the player signs.
 */
export function minorSalaryForDates(firstSignedOn:string,periods:readonly MinorDatedPaidPeriod[]):{usd:number;days:number} {
 if(!validISODate(firstSignedOn))throw new USRuleError('contract');
 const ordered=[...periods].sort((a,b)=>a.from.localeCompare(b.from));
 for(const [i,p] of ordered.entries())if(!validISODate(p.from)||!validISODate(p.through)||p.from>p.through||i>0&&p.from<=ordered[i-1]!.through)throw new USRuleError('contract');
 return minorSalaryAccrual(ordered.map(p=>{
  const from=p.from<firstSignedOn?firstSignedOn:p.from;
  const days=from>p.through?0:Math.round((Date.parse(p.through)-Date.parse(from))/86400000)+1;
  return p.kind==='championship'?{kind:p.kind,level:p.level,days}:{kind:p.kind,days};
 }));
}
