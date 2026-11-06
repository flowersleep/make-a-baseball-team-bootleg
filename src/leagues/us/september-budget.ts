/** S-min: an evidenced exception for a mandatory September place, never extra FA funds. */
import {validISODate} from './calendar';
import {MAJOR_MINIMUM_USD_2026} from './contracts';
import {USRuleError} from './types';
export interface USSeptemberMinimumReceipt {
 policy:'S-min';date:string;clubId:string;playerId:string;opening:string;closing:string;
 payrollLimitUSD:number;committedPayrollUSD:number;annualUSD:number;
 cashUSD:number;remainingBaseUSD:number;overBudgetUSD:number;
}
const days=(a:string,b:string)=>(Date.parse(b)-Date.parse(a))/86400000+1;
export function septemberRemainingBase(annualUSD:number,date:string,opening:string,closing:string):number {
 if(![date,opening,closing].every(validISODate)||opening>date||date>closing||opening.slice(0,4)!==closing.slice(0,4))throw new USRuleError('calendar');
 // The same actual championship-calendar denominator as P-pay. No 172-day service divisor.
 return Math.round(annualUSD*days(date,closing)/days(opening,closing)*100)/100;
}
export function validateUSSeptemberMinimum(r:USSeptemberMinimumReceipt):void {
 if(!r||r.policy!=='S-min'||!r.clubId||!r.playerId||!validISODate(r.date)||r.date.slice(5)<'09-01'||
   ![r.payrollLimitUSD,r.committedPayrollUSD,r.annualUSD,r.cashUSD].every(n=>Number.isSafeInteger(n)&&n>=0)||
   r.committedPayrollUSD<=r.payrollLimitUSD||r.annualUSD!==MAJOR_MINIMUM_USD_2026||
   r.remainingBaseUSD!==septemberRemainingBase(r.annualUSD,r.date,r.opening,r.closing)||r.remainingBaseUSD>r.cashUSD||
   r.overBudgetUSD!==r.committedPayrollUSD+r.annualUSD-r.payrollLimitUSD)throw new USRuleError('contract');
}
