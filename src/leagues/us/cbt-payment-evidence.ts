/** Cash payment year and CBT contract year can differ. Only an actually
 * observed payroll ledger can supply an earlier signing/termination payment. */
import {validateUSPayrollLedger,type USPayrollLedger} from './payroll-ledger';
import {USRuleError} from './types';
export function usCBTPaymentLedgers(current:USPayrollLedger,prior:readonly USPayrollLedger[]=[]):(year:number)=>USPayrollLedger {
 const rows=new Map<number,USPayrollLedger>(),checked=new Set<number>();
 for(const row of prior){if(row.year>=current.year||rows.has(row.year))throw new USRuleError('calendar');rows.set(row.year,row);}
 rows.set(current.year,current);
 return year=>{const row=rows.get(year);if(!row||!row.through)throw new USRuleError('contract');if(!checked.has(year)){validateUSPayrollLedger(row);checked.add(year);}return row;};
}
