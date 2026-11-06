/** Contract terms observed alongside the payroll clock. Legacy salary intervals
 * are not retroactively filled with today's terms or current team ownership. */
import {addCalendarDays,validISODate} from './calendar';
import {validateUSDContract,type USDContract} from './personnel';
import type {USPayrollLedger} from './payroll-ledger';
import {USRuleError} from './types';
export interface USPayrollContractEvidence {
 version:1;from:string;through:string;
 players:Record<string,{from:string;through:string;contract:USDContract|null}[]>;
}
export function validateUSPayrollContractEvidence(e:USPayrollContractEvidence,ledger:Pick<USPayrollLedger,'opening'|'through'>):void {
 if(!e||e.version!==1||!validISODate(e.from)||!validISODate(e.through)||e.from<ledger.opening||e.from>e.through||e.through!==ledger.through||!e.players)throw new USRuleError('calendar');
 for(const [id,rows] of Object.entries(e.players)){
  if(!id||!Array.isArray(rows)||!rows.length||rows.at(-1)!.through!==e.through)throw new USRuleError('contract');
  for(const [i,r] of rows.entries()){
   if(!validISODate(r.from)||!validISODate(r.through)||r.from<e.from||r.from>r.through||r.through>e.through||i>0&&r.from!==addCalendarDays(rows[i-1]!.through,1))throw new USRuleError('calendar');
   if(r.contract!==null)validateUSDContract(r.contract);
  }
 }
}
/** The caller has observed every payroll date in [from, through] using these
 * unchanged terms. Calls after a legacy load start new evidence on that date.
 * All snapshots are detached from mutable roster/contracts before being saved. */
export function recordUSPayrollContractEvidence(ledger:USPayrollLedger,from:string,through:string,contracts:Record<string,USDContract>):void {
 const old=ledger.contractEvidence;
 if(!validISODate(from)||!validISODate(through)||from<ledger.opening||from>through||through!==ledger.through||old&&from!==addCalendarDays(old.through,1))throw new USRuleError('calendar');
 const changes:{id:string;contract:USDContract|null;same:boolean}[]=[];
 for(const id of new Set([...Object.keys(old?.players??{}),...Object.keys(contracts)])){
  const contract=contracts[id]??null,prior=old?.players[id]?.at(-1);
  if(!id)throw new USRuleError('contract');
  const same=!!prior&&JSON.stringify(prior.contract)===JSON.stringify(contract);
  if(!same&&contract)validateUSDContract(contract);
  changes.push({id,contract,same});
 }
 const evidence=old??{version:1 as const,from,through,players:{}};
 for(const change of changes){
  const rows=evidence.players[change.id]??=[];
  if(change.same)rows.at(-1)!.through=through;
  else rows.push({from,through,contract:change.contract?structuredClone(change.contract):null});
 }
 evidence.through=through;ledger.contractEvidence=evidence;
}
