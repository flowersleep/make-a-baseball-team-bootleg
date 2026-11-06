/** Major-list membership and minimum absence periods, MLR 2(c)(1).
 * These checks neither diagnose an injury nor choose an IL placement. Medical
 * recovery, roster transactions and CPU decisions must supply their own facts. */
import {addCalendarDays,validISODate} from './calendar';
import {USRuleError} from './types';
import type {USRole} from './roster';

export type USMajorInjuredList = {days:7;diagnosis:'concussion'}|{days:10|15|60};

/** Runtime validation also applies to JSON input; an arbitrary duration must
 * not be accepted merely because TypeScript callers normally use a union. */
export function validUSMajorInjuredList(role:USRole,list:USMajorInjuredList):boolean {
 if(!['position','pitcher','twoWay'].includes(role)||!list||typeof list!=='object')return false;
 if(list.days===7)return list.diagnosis==='concussion';
 if(list.days===10)return role==='position';
 if(list.days===15)return role==='pitcher'||role==='twoWay';
 return list.days===60;
}

/** The first date allowed by the minimum absence alone. This is NOT a medical
 * clearance or a legal transaction approval. Prior short-list days remain part
 * of effectiveFrom when transferring to60; preseason60-day time starts on the
 * championship opening date. Other placement/retroactivity facts are separate. */
export function minimumUSMajorILReturnDate(days:USMajorInjuredList['days'],effectiveFrom:string,opening:string):string {
 if(![7,10,15,60].includes(days))throw new USRuleError('roster');
 if(!validISODate(effectiveFrom)||!validISODate(opening)||effectiveFrom.slice(0,4)!==opening.slice(0,4))throw new USRuleError('calendar');
 const date=addCalendarDays(days===60&&effectiveFrom<opening?opening:effectiveFrom,days);
 if(!validISODate(date))throw new USRuleError('calendar');
 return date;
}
