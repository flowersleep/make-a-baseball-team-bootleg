/** CBA XXIII(C)(2)(b), (c), (E)(2): dated guaranteed-contract valuation.
 * Cash paid, championship salary allocation and registration are separate facts.
 * No estimated service days or invented prior tax payments enter these functions. */
import {addCalendarDays,validISODate} from './calendar';
import {validateUSDContract,type USDContract} from './personnel';
import {USRuleError} from './types';
import {usCBTContractYear} from './cbt-calendar';

export interface USCBTSeasonWindow {opening:string;closing:string}
export interface USCBTContractValuation {
 scope:'initial'|'assignment';
 yearWeights:Record<number,number>;
 baseUSD:number;signingBonusUSD:number;guaranteedYears:number;aavUSD:number;
 salaryByYear:Record<number,number>;
}
const money=(n:number)=>Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;
const days=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)+1;
function checkWindow(w:USCBTSeasonWindow):number {
 if(!validISODate(w.opening)||!validISODate(w.closing)||w.opening>w.closing||w.opening.slice(0,4)!==w.closing.slice(0,4))throw new USRuleError('calendar');
 return Number(w.opening.slice(0,4));
}
export function usCBTSeasonFraction(w:USCBTSeasonWindow,from:string,through:string):number {
 checkWindow(w);if(!validISODate(from)||!validISODate(through)||from>through)throw new USRuleError('calendar');
 const a=from>w.opening?from:w.opening,b=through<w.closing?through:w.closing;
 return a>b?0:days(a,b)/days(w.opening,w.closing);
}
/** Explicit weights preserve the original first-year partial season in later
 * years. An assignment uses only remaining years and excludes the bonus already
 * paid by the assignor; that payment is reconciled separately below. */
export function valueUSGuaranteedCBT(contract:USDContract,facts:{scope:'initial'|'assignment';yearWeights:Record<number,number>}):USCBTContractValuation {
 validateUSDContract(contract);
 const rows=[...contract.salaries].sort((a,b)=>a.year-b.year),years=Object.keys(facts.yearWeights).map(Number).sort((a,b)=>a-b);
 if(contract.kind!=='major'||contract.majorSalaryGuaranteed!==true||!['initial','assignment'].includes(facts.scope)||!years.length||years.some((y,i)=>!Number.isSafeInteger(y)||!rows.some(r=>r.year===y)||i>0&&y!==years[i-1]!+1||!Number.isFinite(facts.yearWeights[y])||facts.yearWeights[y]!<=0||facts.yearWeights[y]!>1||i>0&&facts.yearWeights[y]!==1)||rows.some((r,i)=>i>0&&r.year!==rows[i-1]!.year+1)||years.at(-1)!==rows.at(-1)!.year||facts.scope==='initial'&&years[0]!==rows[0]!.year)throw new USRuleError('contract');
 const baseUSD=rows.reduce((sum,r)=>sum+r.majorUSD*(facts.yearWeights[r.year]??0),0),signingBonusUSD=facts.scope==='initial'?contract.signingBonusUSD:0;
 const guaranteedYears=years.reduce((n,y)=>n+facts.yearWeights[y]!,0),aavUSD=(baseUSD+signingBonusUSD)/guaranteedYears;
 if(!money(baseUSD)||!money(aavUSD))throw new USRuleError('contract');
 return {scope:facts.scope,yearWeights:{...facts.yearWeights},baseUSD,signingBonusUSD,guaranteedYears,aavUSD,salaryByYear:Object.fromEntries(years.map(year=>[year,aavUSD*facts.yearWeights[year]!]))};
}
/** Actual paid days in the first guaranteed season are supplied by the caller.
 * The 172-day service cap is never a salary or AAV denominator. */
export function valueUSNewGuaranteedCBT(contract:USDContract,firstWindow:USCBTSeasonWindow,firstPaidFrom:string):USCBTContractValuation {
 const year=checkWindow(firstWindow),rows=[...contract.salaries].sort((a,b)=>a.year-b.year);
 if(year!==rows[0]?.year||!validISODate(firstPaidFrom)||firstPaidFrom>firstWindow.closing||contract.signedOn&&firstPaidFrom<contract.signedOn)throw new USRuleError('calendar');
 const fraction=usCBTSeasonFraction(firstWindow,firstPaidFrom,firstWindow.closing);
 return valueUSGuaranteedCBT(contract,{scope:'initial',yearWeights:Object.fromEntries(rows.map((r,i)=>[r.year,i===0?fraction:1]))});
}
/** The former club owns the assignment date for CBT; the new club starts the
 * next day, independently of when the player reports or joins an active roster. */
export function valueUSAssignedGuaranteedCBT(contract:USDContract,date:string,window:USCBTSeasonWindow):USCBTContractValuation|null {
 const year=checkWindow(window);
 if(!validISODate(date)||Number(date.slice(0,4))!==year&&usCBTContractYear(date)!==year)throw new USRuleError('calendar');
 validateUSDContract(contract);
 if(contract.kind!=='major'||contract.majorSalaryGuaranteed!==true||contract.signedOn&&date<contract.signedOn)throw new USRuleError('contract');
 const fraction=date>=window.closing?0:usCBTSeasonFraction(window,addCalendarDays(date,1),window.closing);
 const rows=contract.salaries.filter(r=>r.year>year||r.year===year&&fraction>0);
 if(!rows.length)return null;
 return valueUSGuaranteedCBT(contract,{scope:'assignment',yearWeights:Object.fromEntries(rows.map(r=>[r.year,r.year===year?fraction:1]))});
}
export interface USCBTAssignorReconciliation {
 basis:'CBA-XXIII(C)(2)(b)(i)(B)';receiptId:string;
 netPaidMinusAllocatedUSD:number;
 kind:'none'|'undercharge'|'overcharge';
 /** Overcharge rows are salary-base reductions, not a cash refund or tax credit.
  * Prior-year tax credits require that year's actual assessed tax calculation. */
 salaryAdjustmentsByYear:Record<number,number>;
}
/** Only complete observed totals may be reconciled. Unknown historical cash or
 * tax allocations cannot be replaced with the current contract's face value. */
export function reconcileUSCBTAssignor(facts:{paidUSD:number;allocatedUSD:number;priorYearWeights:Record<number,number>;remainingYearWeights:Record<number,number>;receiptId:string}):USCBTAssignorReconciliation {
 const check=(weights:Record<number,number>)=>Object.entries(weights).every(([y,w])=>Number.isSafeInteger(Number(y))&&Number(y)>=1000&&Number(y)<=9999&&Number.isFinite(w)&&w>0&&w<=1);
 if(!money(facts.paidUSD)||!money(facts.allocatedUSD)||!facts.receiptId||!check(facts.priorYearWeights)||!check(facts.remainingYearWeights))throw new USRuleError('contract');
 const diff=facts.paidUSD-facts.allocatedUSD,kind=diff===0?'none':diff>0?'undercharge':'overcharge';
 const weights=kind==='undercharge'?facts.remainingYearWeights:facts.priorYearWeights,total=Object.values(weights).reduce((n,w)=>n+w,0);
 if(kind!=='none'&&total===0)throw new USRuleError('contract');
 return {basis:'CBA-XXIII(C)(2)(b)(i)(B)',receiptId:facts.receiptId,netPaidMinusAllocatedUSD:diff,kind,salaryAdjustmentsByYear:kind==='none'?{}:Object.fromEntries(Object.entries(weights).map(([year,w])=>[year,diff*w/total]))};
}
