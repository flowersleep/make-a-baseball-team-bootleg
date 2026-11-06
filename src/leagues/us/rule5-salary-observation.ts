import type {USPayrollAssignment} from './payroll-ledger';
import type {USRosterTransactionBook} from './roster-transactions';
import type {USDContract} from './personnel';
import {USRuleError} from './types';
/** A later renegotiated UPC must have its own allocation, never silently inherit
 * or erase a prior return obligation. No such renegotiation is inferred here. */
export function attachUSRule5SalaryShares(assignments:Record<string,USPayrollAssignment>,contracts:Record<string,USDContract>,book:USRosterTransactionBook|undefined,date:string):void {
 for(const a of Object.values(assignments))delete a.rule5Share;
 for(const r of Object.values(book?.rule5Transfers??{})){
  const share=r.salaryShare,id=share.playerId,a=assignments[id],c=contracts[id];
  if(date<share.from||date>share.through||!a||a.employment==='unpaid')continue;
  if(!c||c.clubId!==share.originalClub)throw new USRuleError('contract');
  const terms=({clubId:_club,previousTerms:_previous,...t}:USDContract)=>JSON.stringify(t);
  if(terms(c)!==terms(r.contract))throw new USRuleError('contract');
  if(a.rule5Share&&a.rule5Share.noticeId!==share.noticeId)throw new USRuleError('contract');
  a.rule5Share=share;
 }
}
