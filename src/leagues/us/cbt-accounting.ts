/** Frozen 2026 CBA XXIII valuation, separate from F1 cash accounting and VI(B) salary cuts. */
import {competitiveBalanceTax} from './contracts';
import {currentUSDSigningBonus,validateUSDContract,type USDContract} from './personnel';
import {USRuleError} from './types';
import {valueUSGuaranteedCBT,type USCBTContractValuation} from './cbt-contract-allocation';
import {validISODate} from './calendar';
import {validateUSCBTAssignedOutValue,validateUSCBTAssignmentTaxReceipt,usCBTAssignmentCurrentAdjustment,type USCBTAssignedOutValue,type USCBTAssignmentTaxReceipt} from './cbt-assignment-valuation';
import {usContinuingReleaseValue,validateUSCBTContinuingRelease,type USCBTContinuingRelease} from './cbt-continuing-release';
const nonnegative=(n:number)=>Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;
export interface USCBTBenefitsFacts {
  participants:30|32;previousExtendedActualUSD:number;
  previousSalaryTotalUSD:number;currentSalaryTotalUSD:number;previousCBTFundingDeductionUSD:number;
  /** 32-club adaptation requires an explicit selected policy; never quietly retain 1/30. */
  preArbitrationAllocation:'equalPool'|'fixed2026PerClub';policyReceiptId:string;
}
export interface USCBTBenefitsReceipt {
  baseTotalUSD:number;extendedTotalUSD:number;benefitsPerClubUSD:number;preArbitrationPerClubUSD:number;policyReceiptId:string;
}
export function calculateUSCBTBenefits(f:USCBTBenefitsFacts):USCBTBenefitsReceipt {
  if(![30,32].includes(f.participants)||![f.previousExtendedActualUSD,f.previousSalaryTotalUSD,f.currentSalaryTotalUSD,f.previousCBTFundingDeductionUSD].every(nonnegative)||f.previousSalaryTotalUSD<=0||f.previousCBTFundingDeductionUSD>3500000||!['equalPool','fixed2026PerClub'].includes(f.preArbitrationAllocation)||!f.policyReceiptId)throw new USRuleError('contract');
  const baseTotalUSD=207140000-f.previousCBTFundingDeductionUSD,extendedTotalUSD=Math.max(276861210,f.previousExtendedActualUSD*Math.max(1.04,f.currentSalaryTotalUSD/f.previousSalaryTotalUSD));
  return {baseTotalUSD,extendedTotalUSD,benefitsPerClubUSD:(baseTotalUSD+extendedTotalUSD)/f.participants,preArbitrationPerClubUSD:50000000/(f.preArbitrationAllocation==='equalPool'?f.participants:30),policyReceiptId:f.policyReceiptId};
}
export interface USCBTPlainContractFacts {
  /** The caller certifies no trade/assignment, deferral, option, retained salary or non-cash covenant.
   * Those transactions need an audited adjustment/allocation rather than this plain-contract helper. */
  scope:'unchangedPlainContract';signedBeforeOpeningDay:true;
  actualBaseballSalaryUSD:number;earnedBonusesUSD:number;salaryLostToInactiveListUSD:number;
}
/** Existing C1/T1 flat guaranteed contracts use AAV; split UPCs use actual salary.
 * Minor UPCs are excluded until an actual Major UPC is selected. */
export function calculateUSPlainContractCBT(contract:USDContract,year:number,f:USCBTPlainContractFacts):number {
  validateUSDContract(contract);
  if(f.scope!=='unchangedPlainContract'||f.signedBeforeOpeningDay!==true||![f.actualBaseballSalaryUSD,f.earnedBonusesUSD,f.salaryLostToInactiveListUSD].every(nonnegative)||!contract.salaries.some(r=>r.year===year)||contract.majorSalaryGuaranteed===undefined)throw new USRuleError('contract');
  if(contract.kind==='minor')return 0;
  if(contract.majorSalaryGuaranteed){
    const aav=valueUSGuaranteedCBT(contract,{scope:'initial',yearWeights:Object.fromEntries(contract.salaries.map(r=>[r.year,1]))}).salaryByYear[year]!;
    if(f.salaryLostToInactiveListUSD>aav)throw new USRuleError('contract');return aav+f.earnedBonusesUSD-f.salaryLostToInactiveListUSD;
  }
  // XXIII(C)(2)(e) values split contracts by actual annual earnings, including
  // a returning two-year minor UPC subsequently selected to the major reserve list.
  // No guaranteed years: signing bonus belongs to the first contract year, CBA XXIII(E)(3).
  return calculateUSSplitContractCBT(contract,year,f.actualBaseballSalaryUSD,f.earnedBonusesUSD);
}
/** Split UPCs use actual earnings under that Major UPC, including its minor
 * assignment salary. Earlier earnings under a separate Minor UPC are excluded. */
export function calculateUSSplitContractCBT(contract:USDContract,year:number,actualMajorUPCEarningsUSD:number,earnedBonusesUSD:number):number {
  validateUSDContract(contract);
  if(contract.kind!=='major'||contract.majorSalaryGuaranteed!==false||!contract.salaries.some(r=>r.year===year)||![actualMajorUPCEarningsUSD,earnedBonusesUSD].every(nonnegative))throw new USRuleError('contract');
  return actualMajorUPCEarningsUSD+earnedBonusesUSD+(year===contract.signedYear?currentUSDSigningBonus(contract):0);
}
export interface USCBTContractValue {
  id:string;valueUSD:number;receiptId:string;
  /** Separate UPCs of one player at one club. Only one level is allowed; the
   * released UPC's actual earnings must not replace the new UPC's future AAV. */
  components?:USCBTContractValue[];
  /** Retain first-year partial AAV for the same contract in later seasons. */
  contract?:USDContract;valuation?:USCBTContractValuation;
  assignedOut?:USCBTAssignedOutValue;
  continuedRelease?:USCBTContinuingRelease;
  /** Dated, club-specific actual salary rather than the closing roster's owner. */
  allocation?:{basis:'observed-split-upc'|'observed-major-upc-earnings';through:string;majorUSD:number;minorSplitUSD:number;bonusUSD:number;terminationUSD:number;paymentReceiptIds:string[];terminatedGuaranteeReceiptIds?:string[];priorYearPayments?:{id:string;date:string;usd:number;kind:'signingBonus'|'termination'}[]};
}
export interface USCBTClubFacts {
  year:number;clubId:string;contracts:USCBTContractValue[];
  /** Explicit trade cash, termination, deferral and arbitration-panel adjustments. */
  adjustments:{id:string;usd:number;receiptId:string}[];
  assignmentReconciliations?:USCBTAssignmentTaxReceipt[];
  /** Also retained in a prepayment year with no covered-season tax salary. */
  continuingReleaseObligations?:USCBTContinuingRelease[];
  benefits:USCBTBenefitsReceipt;previousConsecutiveTaxYears:number;previousConsecutiveSecondSurchargeYears:number;
}
export interface USCBTClubReceipt {
  year:number;clubId:string;salaryValueUSD:number;adjustmentsUSD:number;benefitsUSD:number;preArbitrationPoolUSD:number;
  /** Whole dollars are rounded once for the existing 2026 tax calculator. */
  taxablePayrollUSD:number;tax:ReturnType<typeof competitiveBalanceTax>;policyReceiptId:string;
  contractValues?:USCBTContractValue[];
  assignmentReconciliations?:USCBTAssignmentTaxReceipt[];
  continuingReleaseObligations?:USCBTContinuingRelease[];
}
export function usCBTContractLeaves(values:readonly USCBTContractValue[]):USCBTContractValue[] {
  return values.flatMap(r=>r.components??[r]);
}
/** New obligation evidence is checked on save load as well as year closing.
 * Older receipts without these optional fields retain their existing meaning. */
export function validateUSCBTReleaseEvidence(f:Pick<USCBTClubReceipt,'year'|'clubId'|'contractValues'|'continuingReleaseObligations'>):void {
 const leaves=usCBTContractLeaves(f.contractValues??[]),rows=leaves.filter(r=>r.continuedRelease),obligations=f.continuingReleaseObligations??[];
 if(!rows.length&&!obligations.length)return;
 if(!Number.isSafeInteger(f.year)||!f.clubId||new Set(rows.map(r=>r.continuedRelease!.release.id)).size!==rows.length||new Set(obligations.map(r=>r.release.id)).size!==obligations.length)throw new USRuleError('contract');
 for(const r of rows){
  if(!r.contract||r.contract.clubId!==f.clubId||r.valuation||r.allocation||r.assignedOut||r.id!==r.continuedRelease!.release.playerId||r.valueUSD!==usContinuingReleaseValue(r.contract,r.continuedRelease!,f.year))throw new USRuleError('contract');
 }
 for(const r of obligations){
  const c=r.release.contract;validateUSCBTContinuingRelease(c,r);
  if(r.release.clubId!==f.clubId||Number(r.release.date.slice(0,4))>f.year||!c.salaries.some(y=>y.year>=f.year))throw new USRuleError('contract');
  const matching=rows.filter(v=>v.continuedRelease!.release.id===r.release.id),covered=c.salaries.some(y=>y.year===f.year);
  if(covered?(matching.length!==1||JSON.stringify(matching[0]!.continuedRelease)!==JSON.stringify(r)):matching.length!==0)throw new USRuleError('contract');
 }
}
/** Club receipts retain one row per player even after a same-club re-signing. */
export function combineUSCBTContractValues(values:readonly USCBTContractValue[]):USCBTContractValue[] {
  const byPlayer=new Map<string,USCBTContractValue[]>();
  for(const row of usCBTContractLeaves(values)){
    const rows=byPlayer.get(row.id)??[];rows.push(row);byPlayer.set(row.id,rows);
  }
  return [...byPlayer].map(([id,rows])=>rows.length===1?rows[0]!:{id,valueUSD:rows.reduce((sum,r)=>sum+r.valueUSD,0),receiptId:`combined:${rows.map(r=>r.receiptId).join('|')}`,components:rows});
}
export function settleUSClubCBT(f:USCBTClubFacts):USCBTClubReceipt {
  if(!Number.isSafeInteger(f.year)||!f.clubId||!f.benefits.policyReceiptId||new Set(f.contracts.map(r=>r.id)).size!==f.contracts.length||new Set(f.adjustments.map(r=>r.id)).size!==f.adjustments.length||f.contracts.some(r=>!r.id||!r.receiptId||!nonnegative(r.valueUSD))||f.adjustments.some(r=>!r.id||!r.receiptId||!Number.isFinite(r.usd))||![f.benefits.benefitsPerClubUSD,f.benefits.preArbitrationPerClubUSD].every(nonnegative))throw new USRuleError('contract');
  const salaryValueUSD=f.contracts.reduce((sum,r)=>sum+r.valueUSD,0),adjustmentsUSD=f.adjustments.reduce((sum,r)=>sum+r.usd,0),taxablePayrollUSD=Math.round(salaryValueUSD+adjustmentsUSD+f.benefits.benefitsPerClubUSD+f.benefits.preArbitrationPerClubUSD);
  if(taxablePayrollUSD<0)throw new USRuleError('contract');
  for(const r of f.contracts)if(r.components){
    if(r.contract||r.valuation||r.allocation||r.assignedOut||r.continuedRelease||r.components.length<2||r.components.some(c=>c.components||c.id!==r.id||!c.receiptId||!nonnegative(c.valueUSD))||r.components.reduce((sum,c)=>sum+c.valueUSD,0)!==r.valueUSD)throw new USRuleError('contract');
  }
  const leaves=usCBTContractLeaves(f.contracts);
  if(new Set(leaves.map(r=>r.receiptId)).size!==leaves.length)throw new USRuleError('contract');
  for(const r of leaves)if(r.contract){
    validateUSDContract(r.contract);
    // A winter assignment may precede every covered season. Its zero-current
    // row preserves the incoming AAV or outgoing reconciliation for later years.
    const futureAssignment=r.valueUSD===0&&r.contract.salaries.every(y=>y.year>f.year)&&(!!r.assignedOut||r.valuation?.scope==='assignment');
    if(r.contract.kind!=='major'||r.contract.clubId!==f.clubId||!r.contract.salaries.some(y=>y.year===f.year)&&!futureAssignment)throw new USRuleError('contract');
  }
  for(const r of leaves)if(r.valuation){
    if(!r.contract||(r.valuation.salaryByYear[f.year]??0)!==r.valueUSD||JSON.stringify(valueUSGuaranteedCBT(r.contract,r.valuation))!==JSON.stringify(r.valuation))throw new USRuleError('contract');
  }
  for(const r of leaves)if(r.assignedOut){
    if(!r.contract||r.valuation||r.allocation)throw new USRuleError('contract');
    validateUSCBTAssignedOutValue(r.contract,r.assignedOut,f.year,r.valueUSD);
  }
  validateUSCBTReleaseEvidence({year:f.year,clubId:f.clubId,contractValues:f.contracts,continuingReleaseObligations:f.continuingReleaseObligations});
  for(const r of leaves)if(r.allocation){
    const a=r.allocation,amounts=[a.majorUSD,a.minorSplitUSD,a.bonusUSD,a.terminationUSD];
    if(r.valuation||!['observed-split-upc','observed-major-upc-earnings'].includes(a.basis)||!validISODate(a.through)||!a.through.startsWith(`${f.year}-`)||!amounts.every(nonnegative)||Math.round(amounts.reduce((n,v)=>n+v,0)*100)/100!==r.valueUSD||new Set(a.paymentReceiptIds).size!==a.paymentReceiptIds.length||a.paymentReceiptIds.some(id=>!id))throw new USRuleError('contract');
    const terminations=a.terminatedGuaranteeReceiptIds??[];
    if(a.basis==='observed-major-upc-earnings'&&!terminations.length||a.basis==='observed-split-upc'&&terminations.length||new Set(terminations).size!==terminations.length||terminations.some(id=>!a.paymentReceiptIds.includes(id)))throw new USRuleError('contract');
    const earlier=a.priorYearPayments??[];
    if(new Set(earlier.map(p=>p.id)).size!==earlier.length||earlier.some(p=>!a.paymentReceiptIds.includes(p.id)||!validISODate(p.date)||Number(p.date.slice(0,4))>=f.year||!nonnegative(p.usd)||!['signingBonus','termination'].includes(p.kind))||earlier.filter(p=>p.kind==='signingBonus').reduce((n,p)=>n+p.usd,0)>a.bonusUSD||earlier.filter(p=>p.kind==='termination').reduce((n,p)=>n+p.usd,0)>a.terminationUSD)throw new USRuleError('contract');
  }
  if(f.assignmentReconciliations&&(new Set(f.assignmentReconciliations.map(r=>r.receiptId)).size!==f.assignmentReconciliations.length||f.assignmentReconciliations.some(r=>r.year!==f.year||r.fromClub!==f.clubId)))throw new USRuleError('contract');
  for(const r of f.assignmentReconciliations??[]){
    validateUSCBTAssignmentTaxReceipt(r);
    if(!leaves.some(v=>v.receiptId===r.assignorValue.receiptId&&JSON.stringify(v)===JSON.stringify(r.assignorValue)))throw new USRuleError('contract');
    const expected=usCBTAssignmentCurrentAdjustment(r),actual=f.adjustments.filter(a=>a.receiptId===r.receiptId);
    if(expected!==undefined&&(actual.length!==1||actual[0]!.usd!==expected)||expected===undefined&&actual.length)throw new USRuleError('contract');
  }
  const obligations=f.continuingReleaseObligations??[];
  return {year:f.year,clubId:f.clubId,salaryValueUSD,adjustmentsUSD,benefitsUSD:f.benefits.benefitsPerClubUSD,preArbitrationPoolUSD:f.benefits.preArbitrationPerClubUSD,taxablePayrollUSD,tax:competitiveBalanceTax(taxablePayrollUSD,f.previousConsecutiveTaxYears,f.previousConsecutiveSecondSurchargeYears),policyReceiptId:f.benefits.policyReceiptId,...(f.contracts.some(r=>r.contract||r.valuation||r.allocation||r.components||r.assignedOut)?{contractValues:structuredClone(f.contracts)}:{}),...(f.assignmentReconciliations?.length?{assignmentReconciliations:structuredClone(f.assignmentReconciliations)}:{}),...(obligations.length?{continuingReleaseObligations:structuredClone(obligations)}:{})};
}
