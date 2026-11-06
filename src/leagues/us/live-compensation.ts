/** CBA VI(B) salary-cut evidence. These adjusted prior salary rates are not cash
 * payroll, not CBT AAV, and not capped by 172 service days. */
import {MAJOR_MINIMUM_USD_2026} from './contracts';
import {currentUSDSigningBonus,validatePersonnel,type USPersonnel,type USDContract} from './personnel';
import {validateUSAnnualContractBook,type USAnnualContractBook,type USAnnualCompensation} from './annual-contracts';
import {USRuleError} from './types';

export interface USLiveCompensationFacts {
  /** Actual MLB + minor basic salary only: excludes signing/performance/award bonuses. */
  actualBaseballEarningsUSD:number;
  /** Salary withheld because of fines, suspensions or deductions must be restored for VI(B). */
  salaryDeductionsRestoredUSD:number;
  /** True when further basic salary is still payable this calendar year. */
  provisional?:boolean;
}
const money=(n:number)=>Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;
/** Only the implemented plain USD contract schema is priced here: no unrecorded
 * deferred payments, personal services, options or performance bonus elections. */
export function usSalaryCutCompensation(contract:USDContract,year:number,facts:USLiveCompensationFacts):USAnnualCompensation {
  const rows=[...contract.salaries].sort((a,b)=>a.year-b.year),row=rows.find(r=>r.year===year);
  if(!row||!facts||!money(facts.actualBaseballEarningsUSD)||!money(facts.salaryDeductionsRestoredUSD)||facts.provisional!==undefined&&typeof facts.provisional!=='boolean')throw new USRuleError('contract');
  const conforms=rows.every((r,i)=>(i<1||r.majorUSD>=rows[i-1]!.majorUSD*0.8)&&(i<2||r.majorUSD>=rows[i-2]!.majorUSD*0.7));
  const majorUSD=(conforms?row.majorUSD:rows.reduce((sum,r)=>sum+r.majorUSD,0)/rows.length)+currentUSDSigningBonus(contract)/rows.length;
  const earnings=facts.actualBaseballEarningsUSD+facts.salaryDeductionsRestoredUSD;
  const minorAnnualUSD=row.minorAnnualUSD===undefined?(contract.kind==='major'?majorUSD:earnings):row.minorAnnualUSD>=MAJOR_MINIMUM_USD_2026?row.minorAnnualUSD:Math.max(row.minorAnnualUSD,earnings);
  return {year,majorUSD,minorAnnualUSD,basis:'CBA-VI(B)',actualBaseballEarningsUSD:facts.actualBaseballEarningsUSD,salaryDeductionsRestoredUSD:facts.salaryDeductionsRestoredUSD,provisional:facts.provisional??false};
}
export function recordUSLiveCompensation(personnel:USPersonnel,book:USAnnualContractBook,year:number,facts:Record<string,USLiveCompensationFacts>):USAnnualContractBook {
  validatePersonnel(personnel);validateUSAnnualContractBook(book);if(!Number.isSafeInteger(year))throw new USRuleError('contract');
  const next=structuredClone(book);
  for(const [id,c] of Object.entries(personnel.contracts)){
    const row=usSalaryCutCompensation(c,year,facts[id]!),old=next.compensation[id]?.find(r=>r.year===year);
    if(old&&JSON.stringify(old)!==JSON.stringify(row)){
      if(!old.provisional||old.basis!==row.basis||old.majorUSD!==row.majorUSD||(old.actualBaseballEarningsUSD??0)>row.actualBaseballEarningsUSD!||(old.salaryDeductionsRestoredUSD??0)>row.salaryDeductionsRestoredUSD!)throw new USRuleError('contract');
      next.compensation[id]=next.compensation[id]!.filter(r=>r.year!==year);next.compensation[id]!.push(row);
    }else if(!old)(next.compensation[id]??=[]).push(row);next.compensation[id]!.sort((a,b)=>a.year-b.year);
  }
  validateUSAnnualContractBook(next);return next;
}
/** A formerly unattached player can sign next year's minor UPC in November and
 * earn this year's T0 training pay. There is no present-year major salary rate. */
export function recordUSWinterOnlyCompensation(book:USAnnualContractBook,ledger:import('./payroll-ledger').USPayrollLedger,receipt:import('./payroll-ledger').USPayrollReceipt):USAnnualContractBook {
 validateUSAnnualContractBook(book);
 if(!receipt.complete||receipt.year!==ledger.year||ledger.through!==`${ledger.year}-12-31`)throw new USRuleError('calendar');
 const next=structuredClone(book);
 for(const [id,rows] of Object.entries(ledger.players)){
  if(next.compensation[id]?.some(r=>r.year===ledger.year)||!rows.some(r=>r.trainingOnly))continue;
  if(rows.some(r=>r.employment!=='unpaid'&&!r.trainingOnly))throw new USRuleError('contract');
  const pay=receipt.players[id];if(!pay||pay.majorUSD!==0||pay.minorSplitUSD!==0)throw new USRuleError('contract');
  (next.compensation[id]??=[]).push({year:ledger.year,majorUSD:0,minorAnnualUSD:pay.minorT0USD,basis:'CBA-VI(B)',actualBaseballEarningsUSD:pay.minorT0USD,salaryDeductionsRestoredUSD:0,provisional:false});
  next.compensation[id]!.sort((a,b)=>a.year-b.year);
 }
 validateUSAnnualContractBook(next);return next;
}
