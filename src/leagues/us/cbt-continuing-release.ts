/** CBA XXIII(C)(2)(d)(ii): prepaying an unchanged multi-year guarantee does
 * not accelerate its tax allocation into the release year. This module only
 * accepts a fully paid, unoffset guarantee with an observed termination.
 * A negotiated reduction, later offset or replacement UPC needs its own proof. */
import {addCalendarDays,validISODate} from './calendar';
import {validateUSDContract,type USDContract} from './personnel';
import {usCBTSeasonFraction,valueUSGuaranteedCBT,valueUSNewGuaranteedCBT,type USCBTContractValuation,type USCBTSeasonWindow} from './cbt-contract-allocation';
import {settleUSPayroll,usMajorPayrollDaySalary,type USPayrollLedger,type USPayrollReceipt,type USPayrollClubCalendar} from './payroll-ledger';
import type {USReleasedObligation} from './roster-transactions';
import {usCBTContractTermsKey} from './cbt-terminated-upc';
import {USRuleError} from './types';

export interface USCBTContinuingRelease {
 basis:'observed-fully-prepaid-guarantee';release:USReleasedObligation;
 window:USCBTSeasonWindow;payrollReceiptId:string;
 payment:{id:string;date:string;usd:number};
 /** Unknown initial partial-year weights are not invented for flat contracts. */
 originalValuation?:USCBTContractValuation;aavUSD:number;
}
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function usRemainingPrepaidGuarantee(c:USDContract,date:string,w:USCBTSeasonWindow):number {
 validateUSDContract(c);usCBTSeasonFraction(w,w.opening,w.closing);
 if(!validISODate(date)||date.slice(0,4)!==w.opening.slice(0,4))throw new USRuleError('calendar');
 const year=Number(date.slice(0,4));
 return Math.round(c.salaries.reduce((sum,r)=>sum+(r.year<year?0:r.majorUSD*(r.year===year?(date>w.closing?0:usCBTSeasonFraction(w,date,w.closing)):1)),0));
}
/** Frozen evidence survives the cash-payment year and cannot be combined with
 * a new valuation or altered termination amount when loaded in a later year. */
export function validateUSCBTContinuingRelease(c:USDContract,r:USCBTContinuingRelease):void {
 validateUSDContract(c);const release=r.release,year=Number(release.date.slice(0,4));
 usCBTSeasonFraction(r.window,r.window.opening,r.window.closing);
 if(r.basis!=='observed-fully-prepaid-guarantee'||!r.payrollReceiptId||!release.id||!release.playerId||!release.settlementReceiptId||!validISODate(release.date)||!c.signedOn||release.date<c.signedOn||c.kind!=='major'||c.majorSalaryGuaranteed!==true||c.salaries.length<2||c.previousTerms?.length||release.clubId!==c.clubId||!equal(release.contract,c)||!c.salaries.some(y=>y.year>=year)||!r.window.opening.startsWith(`${year}-`)||!r.window.closing.startsWith(`${year}-`)||!Number.isSafeInteger(release.amountUSD)||release.amountUSD<0||r.payment.id!==release.id||r.payment.date!==release.date||r.payment.usd!==release.amountUSD||usRemainingPrepaidGuarantee(c,release.date,r.window)!==release.amountUSD)throw new USRuleError('contract');
 const valuation=r.originalValuation?valueUSGuaranteedCBT(c,r.originalValuation):null;
 const flat=c.signingBonusUSD===0&&c.salaries.every(y=>y.majorUSD===c.salaries[0]!.majorUSD);
 if(valuation?(valuation.scope!=='initial'||!equal(valuation,r.originalValuation)||r.aavUSD!==valuation.aavUSD):(!flat||r.aavUSD!==c.salaries[0]!.majorUSD))throw new USRuleError('contract');
}
export function usContinuingReleaseValue(c:USDContract,r:USCBTContinuingRelease,year:number):number {
 validateUSCBTContinuingRelease(c,r);
 if(!Number.isSafeInteger(year)||year<Number(r.release.date.slice(0,4))||!c.salaries.some(y=>y.year===year))throw new USRuleError('contract');
 const value=r.originalValuation?.salaryByYear[year]??r.aavUSD;
 if(!Number.isFinite(value)||value<0)throw new USRuleError('contract');return value;
}
export function observeUSContinuingRelease(f:{release:USReleasedObligation;ledger:USPayrollLedger;receipt:USPayrollReceipt;calendars:Record<string,USPayrollClubCalendar>;payrollReceiptId:string;priorValuation?:USCBTContractValuation}):USCBTContinuingRelease {
 const r=f.release,c=r.contract,id=r.playerId,l=f.ledger,e=l.contractEvidence,cal=f.calendars[c.clubId];
 validateUSDContract(c);
 if(!cal||!l.through||!e||Number(r.date.slice(0,4))!==l.year||r.date>l.through||f.receipt.year!==l.year||f.receipt.through!==l.through||!c.signedOn||!f.payrollReceiptId)throw new USRuleError('contract');
 const window={opening:cal.majorOpening,closing:cal.majorClosing},first=Math.min(...c.salaries.map(y=>y.year));
 // A UPC signed and prepaid before its first covered year still covers full
 // championship seasons. No future game dates or earned salary are invented.
 const originalValuation=f.priorValuation?valueUSGuaranteedCBT(c,f.priorValuation):first>l.year?valueUSGuaranteedCBT(c,{scope:'initial',yearWeights:Object.fromEntries(c.salaries.map(y=>[y.year,1]))}):first===l.year?valueUSNewGuaranteedCBT(c,window,c.signedOn>window.opening?c.signedOn:window.opening):undefined;
 const result:USCBTContinuingRelease={basis:'observed-fully-prepaid-guarantee',release:structuredClone(r),window,payrollReceiptId:f.payrollReceiptId,payment:{id:r.id,date:r.date,usd:r.amountUSD},aavUSD:originalValuation?.aavUSD??c.salaries[0]!.majorUSD,...(originalValuation?{originalValuation}:{})};
 validateUSCBTContinuingRelease(c,result);
 const payments=l.payments.filter(p=>p.playerId===id),matching=payments.filter(p=>p.id===r.id);
 if(matching.length!==1||matching[0]!.kind!=='termination'||matching[0]!.clubId!==c.clubId||matching[0]!.date!==r.date||matching[0]!.usd!==r.amountUSD)throw new USRuleError('contract');
 const rows=l.players[id]??[],contracts=e.players[id]??[],key=usCBTContractTermsKey(c),from=c.signedOn>l.opening?c.signedOn:l.opening;
 if(e.from>from)throw new USRuleError('contract');
 for(let date=from;date<=l.through;date=addCalendarDays(date,1)){
  const actual=contracts.find(row=>row.from<=date&&row.through>=date),pay=rows.find(row=>row.from<=date&&row.through>=date);
  if(!actual||date<r.date&&(!actual.contract||usCBTContractTermsKey(actual.contract)!==key)||date>=r.date&&actual.contract)throw new USRuleError('contract');
  if(pay){
   const ownCalendar=f.calendars[pay.clubId];if(!ownCalendar)throw new USRuleError('calendar');
   const rate=c.salaries.find(y=>y.year===l.year),paid=usMajorPayrollDaySalary(pay,date,ownCalendar);
   if(date>=r.date){if(pay.employment!=='unpaid'||paid)throw new USRuleError('contract');continue;}
   if(!rate||pay.rule5Share||pay.clubId!==c.clubId||pay.contractKind!=='major'||!pay.majorSalaryGuaranteed||pay.majorUSD!==rate.majorUSD||pay.minorAnnualUSD!==(rate.minorAnnualUSD??0)||pay.minorWeeklyUSD!==rate.minorWeeklyUSD)throw new USRuleError('contract');
   if(date>=cal.majorOpening&&date<=cal.majorClosing&&!paid)throw new USRuleError('contract');
  }else if(date<r.date&&c.salaries.some(y=>y.year===l.year)&&date>=cal.majorOpening&&date<=cal.majorClosing)throw new USRuleError('contract');
 }
 // Earlier or later UPCs are separate cases, never hidden by the projection.
 if(contracts.some(row=>row.contract&&usCBTContractTermsKey(row.contract)!==key))throw new USRuleError('contract');
 const bonus=payments.filter(p=>p.kind==='signingBonus');
 if(c.signingBonusUSD&&c.signedOn.startsWith(`${l.year}-`)&&(bonus.length!==1||bonus[0]!.usd!==c.signingBonusUSD||bonus[0]!.date!==c.signedOn||bonus[0]!.clubId!==c.clubId)||bonus.some(p=>p.usd!==c.signingBonusUSD||p.date!==c.signedOn||p.clubId!==c.clubId)||payments.some(p=>p.kind!=='postseason'&&p.id!==r.id&&p.kind!=='signingBonus'))throw new USRuleError('contract');
 const subset:USPayrollLedger={...l,players:rows.length?{[id]:rows}:{},payments,contractEvidence:{...e,players:contracts.length?{[id]:contracts}:{}},...(l.preRosterPay?{preRosterPay:l.preRosterPay[id]?{[id]:l.preRosterPay[id]!}:{}}:{})};
 const recomputed=settleUSPayroll(subset,f.calendars);
 if(!equal(recomputed.players[id],f.receipt.players[id])||f.receipt.playerClubs?.[id]&&!equal(recomputed.playerClubs?.[id],f.receipt.playerClubs[id]))throw new USRuleError('contract');
 return result;
}
