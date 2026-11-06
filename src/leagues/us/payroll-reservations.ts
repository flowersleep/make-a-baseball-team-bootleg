/** Forecast payroll needed to fill explicitly planned vacancies. These are budget
 * reservations, not contracts, players, paid salary, or an automatic roster selection. */
import {USRuleError} from './types';
export type USPayrollReservations=Record<string,number[]>;
export function validateUSPayrollReservations(rows:USPayrollReservations):void {
 for(const [year,values] of Object.entries(rows))if(!/^\d{4}$/.test(year)||!Array.isArray(values)||values.some(n=>!Number.isFinite(n)||n<0))throw new USRuleError('contract');
}
/** Release the smallest placeholder first: a different affiliate assignment cannot
 * silently remove a larger unrelated obligation and under-reserve the remaining pool. */
export function remainingUSPayrollReservation(rows:USPayrollReservations|undefined,year:number,replacements=0):number {
 if(!Number.isSafeInteger(replacements)||replacements<0)throw new USRuleError('contract');
 return [...(rows?.[year]??[])].sort((a,b)=>a-b).slice(replacements).reduce((a,b)=>a+b,0);
}
export function consumeUSPayrollReservation(rows:USPayrollReservations|undefined,year:number):void {
 if(rows?.[year]?.length){rows[year]!.sort((a,b)=>a-b);rows[year]!.shift();}
}
