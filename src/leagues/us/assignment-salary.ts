/** The S-value comparison excludes salary already earned. P-pay uses the
 * actual Major or affiliate pay calendar, including the contemplated date. */
import type {USDContract} from './personnel';
import type {T0MinorPayrollCalendar} from './minor-payroll-calendar';
import type {MinorLevel} from './types';
import {USRuleError} from './types';
import {validISODate} from './calendar';
const days=(from:string,through:string)=>Math.max(0,Math.round((Date.parse(through)-Date.parse(from))/86400000)+1);
export function remainingUSAssignmentSalary(contract:USDContract,date:string,level:MinorLevel,calendars:Record<string,T0MinorPayrollCalendar>,majorWindow:(year:number)=>{majorOpening:string;majorClosing:string}):number {
 if(!validISODate(date)||contract.kind!=='major'||contract.majorSalaryGuaranteed===undefined)throw new USRuleError('contract');
 const year=Number(date.slice(0,4));let sum=0;
 for(const row of contract.salaries.filter(r=>r.year>=year)){
  if(contract.majorSalaryGuaranteed){
   const w=majorWindow(row.year),total=days(w.majorOpening,w.majorClosing);if(!total)throw new USRuleError('calendar');
   sum+=row.majorUSD*days(date>w.majorOpening?date:w.majorOpening,w.majorClosing)/total;
  }else{
   const p=calendars[row.year]?.levels[level];if(!p)throw new USRuleError('calendar');
   const total=days(p.paidSeasonOpening,p.paidSeasonClosing);if(!total)throw new USRuleError('calendar');
   sum+=Math.max(row.minorAnnualUSD??0,row.minorWeeklyUSD*total/7)*days(date>p.paidSeasonOpening?date:p.paidSeasonOpening,p.paidSeasonClosing)/total;
  }
 }
 return Math.round(sum*100)/100;
}
