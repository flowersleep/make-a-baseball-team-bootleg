import { addCalendarDays, validISODate } from './calendar';
import { USRuleError } from './types';
import { optionSeasonResult } from './roster';
import type { USServiceSeason } from './service-history';

export type USDayStatus = 'active'|'majorIL'|'designated'|'optioned'|'minor'|'unattached';
export interface USRegistrationInterval {from:string;through:string;status:USDayStatus}
export interface USOptionExit {date:string;kind:'unconditionalRelease'|'outright'}
export interface USRegistrationLedger {
 opening:string;closing:string;through:string|null;players:Record<string,USRegistrationInterval[]>;
 /** An absent field is an old save with unrecorded transactions; an empty map is a new,
  * complete event stream with no release/outright exits recorded. */
 optionExits?:Record<string,USOptionExit[]>;
}
export function registrationLedger(opening:string,closing:string):USRegistrationLedger {
 if(!validISODate(opening)||!validISODate(closing)||opening>closing||opening.slice(0,4)!==closing.slice(0,4))throw new USRuleError('calendar');
 return {opening,closing,through:null,players:{},optionExits:{}};
}
/** Record the transaction itself. The generic minor/unattached daily status cannot prove it. */
export function recordUSOptionExit(ledger:USRegistrationLedger,id:string,exit:USOptionExit):void {
 if(!ledger.optionExits||!id||!validISODate(exit.date)||exit.date<ledger.opening||exit.date>ledger.closing||!['unconditionalRelease','outright'].includes(exit.kind))throw new USRuleError('contract');
 const rows=ledger.optionExits[id]??=[];
 if(rows.some(r=>r.date===exit.date&&r.kind===exit.kind))throw new USRuleError('contract');
 rows.push({...exit});rows.sort((a,b)=>a.date.localeCompare(b.date));
}
/** One authoritative day at a time, including off-days. Duplicate dates cannot double-credit service.
 * Intervals compact identical consecutive statuses without discarding the registration evidence. */
export function registerDay(ledger:USRegistrationLedger,date:string,statuses:Record<string,USDayStatus>):void {
 const expected=ledger.through?addCalendarDays(ledger.through,1):ledger.opening;
 if(date!==expected||date>ledger.closing||Object.values(statuses).some(s=>!['active','majorIL','designated','optioned','minor','unattached'].includes(s)))throw new USRuleError('calendar');
 // Previously known players missing from a supplied roster are explicitly unattached that day.
 for(const id of new Set([...Object.keys(ledger.players),...Object.keys(statuses)])){
  const status=statuses[id]??'unattached',rows=ledger.players[id]??=[],last=rows.at(-1);
  if(last?.status===status&&addCalendarDays(last.through,1)===date)last.through=date;
  else rows.push({from:date,through:date,status});
 }
 ledger.through=date;
}
const length=(r:USRegistrationInterval)=>Math.round((Date.parse(r.through)-Date.parse(r.from))/86400000)+1;
export function playerYearService(ledger:USRegistrationLedger,id:string):{service:USServiceSeason;majorDays:number;optionedDays:number;optionYearUsed:boolean;optionCreditEvidence:'notNeeded'|'recorded'|'excluded'|'unverifiedLegacy'} {
 const rows=ledger.players[id]??[];
 let majorDays=0,optionedDays=0;
 for(const row of rows){if(row.status==='active'||row.status==='majorIL'||row.status==='designated')majorDays+=length(row);else if(row.status==='optioned')optionedDays+=length(row);}
 const option=optionSeasonResult(optionedDays);
 // The under-20-day exception is settled at the season's close, not while a longer option is still running.
 const completed=ledger.through===ledger.closing;
 const firstOption=rows.find(r=>r.status==='optioned')?.from;
 const potentiallyExcluded=completed&&majorDays===0&&option.serviceCredit>0;
 const exits=ledger.optionExits?.[id]??[];
 if(exits.some(e=>!validISODate(e.date)||e.date<ledger.opening||e.date>ledger.closing||!['unconditionalRelease','outright'].includes(e.kind)))throw new USRuleError('contract');
 const excluded=potentiallyExcluded&&!!firstOption&&exits.some(e=>e.date>=firstOption);
 const optionCreditEvidence=!potentiallyExcluded?'notNeeded':ledger.optionExits===undefined?'unverifiedLegacy':excluded?'excluded':'recorded';
 // XXI(B): zero prior major service, then release/outright, without a subsequent active day.
 // Legacy saves retain their prior numerical view but cannot silently finalize uncertain credit.
 return {service:{year:Number(ledger.opening.slice(0,4)),days:Math.min(172,majorDays+(completed&&!excluded?option.serviceCredit:0)),basis:'recorded'},majorDays,optionedDays,optionYearUsed:option.optionYearUsed,optionCreditEvidence};
}
