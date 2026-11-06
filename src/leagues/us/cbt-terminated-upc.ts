/** CBA XXIII(C)(2)(d)(i): a terminated one-season Major UPC uses actual
 * salary paid. A matching dated settlement is required, including a zero-dollar
 * lawful forfeiture; absence from the closing roster is not termination proof. */
import {validISODate} from './calendar';
import {currentUSDSigningBonus,validateUSDContract,type USDContract} from './personnel';
import type {USPayrollLedger} from './payroll-ledger';
import type {USReleasedObligation} from './roster-transactions';
import {USRuleError} from './types';
import {usCBTPaymentLedgers} from './cbt-payment-evidence';

export const usCBTContractTermsKey=(c:USDContract)=>JSON.stringify({clubId:c.clubId,kind:c.kind,signedYear:c.signedYear,signedOn:c.signedOn,guaranteed:c.majorSalaryGuaranteed,bonus:c.signingBonusUSD,salaries:[...c.salaries].sort((a,b)=>a.year-b.year),...(c.acceptedQualifyingOffer?{acceptedQualifyingOffer:c.acceptedQualifyingOffer}:{})});
export function collectUSSingleYearTerminations(ledger:USPayrollLedger,releases:readonly USReleasedObligation[],priorPayroll:readonly USPayrollLedger[]=[]):Map<string,Map<string,USReleasedObligation>> {
 const index=new Map<string,Map<string,USReleasedObligation>>();
 const paymentLedger=usCBTPaymentLedgers(ledger,priorPayroll);
 for(const r of releases){
  const c=r.contract;
  if(c.kind!=='major'||c.majorSalaryGuaranteed!==true||c.salaries.length!==1||c.salaries[0]!.year!==ledger.year||!ledger.through||r.date>ledger.through)continue;
  validateUSDContract(c);
  // Winter transaction books can span two accounting years. A prior-year
  // zero-dollar forfeiture with no Major bonus creates no current-year payment.
  // Positive prepaid obligations require the original dated ledger below.
  if(validISODate(r.date)&&r.date<ledger.opening&&r.amountUSD===0&&currentUSDSigningBonus(c)===0)continue;
  if(!r.id||!r.playerId||!r.settlementReceiptId||r.clubId!==c.clubId||!validISODate(r.date)||c.signedOn&&r.date<c.signedOn||!Number.isSafeInteger(r.amountUSD)||r.amountUSD<0)throw new USRuleError('contract');
  const source=paymentLedger(Number(r.date.slice(0,4))),payments=source.payments.filter(p=>p.id===r.id&&p.date<=source.through!);
  if(payments.length!==1||payments[0]!.kind!=='termination'||payments[0]!.playerId!==r.playerId||payments[0]!.clubId!==r.clubId||payments[0]!.date!==r.date||payments[0]!.usd!==r.amountUSD)throw new USRuleError('contract');
  const player=index.get(r.playerId)??new Map<string,USReleasedObligation>();
  // Amendments retained in the same final one-season UPC are covered by its
  // termination; another owner's assignment or a multi-year UPC is not.
  for(const terms of [c,...(c.previousTerms??[])]){
   if(terms.kind!=='major'||terms.majorSalaryGuaranteed!==true||terms.clubId!==r.clubId||terms.salaries.length!==1||terms.salaries[0]!.year!==ledger.year)continue;
   const key=usCBTContractTermsKey(terms),old=player.get(key);
   if(old&&old.id!==r.id)throw new USRuleError('contract');
   player.set(key,r);
  }
  index.set(r.playerId,player);
 }
 return index;
}
