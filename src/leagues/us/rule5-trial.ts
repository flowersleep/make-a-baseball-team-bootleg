/** T-camp records observation, not elapsed time since the December selection.
 * This ledger grants no salary, service, option activity or ability growth. */
import type {USRule5Pick} from './rule5-session';
import type {USRosterTransactionBook} from './roster-transactions';
import {addCalendarDays,validISODate} from './calendar';
import {USRuleError} from './types';
export interface USRule5Trial {
 version:1;policy:'T-camp';playerId:string;selectedOn:string;majorOpening:string;
 observedFrom:string;days:{date:string;clubId:string;kind:'spring'|'regular'}[];
}
export const usRule5TrialKey=(id:string,selectedOn:string)=>`${selectedOn}:${id}`;
export function validateUSRule5Trials(rows:Record<string,USRule5Trial>):void {
 for(const [key,r] of Object.entries(rows)){
  if(!r||r.version!==1||r.policy!=='T-camp'||!r.playerId||key!==usRule5TrialKey(r.playerId,r.selectedOn)||![r.selectedOn,r.majorOpening,r.observedFrom].every(validISODate)||Number(r.majorOpening.slice(0,4))!==Number(r.selectedOn.slice(0,4))+1||r.observedFrom<addCalendarDays(r.majorOpening,-33)||!Array.isArray(r.days)||r.days.length>15)throw new USRuleError('calendar');
  for(const [i,d] of r.days.entries())if(!validISODate(d.date)||!d.clubId||!['spring','regular'].includes(d.kind)||d.date<r.observedFrom||Number(d.date.slice(0,4))!==Number(r.majorOpening.slice(0,4))||i>0&&d.date<=r.days[i-1]!.date||d.kind!==(d.date<r.majorOpening?'spring':'regular'))throw new USRuleError('calendar');
 }
}
/** Called on a private state before observing a new interval. Older saves start
 * at their present date; earlier camp attendance is not reconstructed. */
export function prepareUSRule5Trials(book:USRosterTransactionBook,picks:readonly USRule5Pick[],majorOpening:string,observedFrom:string):void {
 if(!validISODate(majorOpening)||!validISODate(observedFrom))throw new USRuleError('calendar');
 const from=[observedFrom,addCalendarDays(majorOpening,-33)].sort().at(-1)!;
 for(const p of picks)if(p.phase==='major'&&Number(p.date.slice(0,4))+1===Number(majorOpening.slice(0,4))){
  const key=usRule5TrialKey(p.id,p.date);if(book.rule5Trials?.[key])continue;
  (book.rule5Trials??={})[key]={version:1,policy:'T-camp',playerId:p.id,selectedOn:p.date,majorOpening,observedFrom:from,days:[]};
 }
}
/** Attendance comes from the roster held on this actual day. Injured,
 * designated or absent players do not receive an assumed trial day. */
export function observeUSRule5TrialDay(book:USRosterTransactionBook,date:string,attending:ReadonlyMap<string,string>):void {
 if(!validISODate(date))throw new USRuleError('calendar');
 for(const r of Object.values(book.rule5Trials??{})){
  if(r.days.length===15||date<r.observedFrom||date.slice(0,4)!==r.majorOpening.slice(0,4))continue;
  const clubId=attending.get(r.playerId);if(!clubId)continue;
  const prior=r.days.at(-1);if(prior&&prior.date>=date){if(prior.date===date&&prior.clubId===clubId)continue;throw new USRuleError('calendar');}
  r.days.push({date,clubId,kind:date<r.majorOpening?'spring':'regular'});
 }
}
export function usRule5TrialCompletion(book:USRosterTransactionBook,id:string,selectedOn:string,through:string):{completedOn:string;receiptId:string}|null {
 const key=usRule5TrialKey(id,selectedOn),r=book.rule5Trials?.[key],last=r?.days[14];
 return last&&last.date<=through?{completedOn:last.date,receiptId:`rule5-trial:${key}`}:null;
}
