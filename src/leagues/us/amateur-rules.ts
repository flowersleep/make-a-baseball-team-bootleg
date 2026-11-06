/** Factual 2022-26 amateur-acquisition arithmetic only. The caller supplies the approved
 * club classification, expanded pick order and pool allocations; none is inferred here.
 * Sources and the explicitly pending 32-club choices: docs/us-amateur-acquisition-proposals.json.
 */
import {rng} from '../../draftroom';
import {validISODate} from './calendar';
import {USRuleError} from './types';

export const US_AMATEUR_RULES_2026={rounds:20,lotteryPicks:6,lotteryIneligibleFloor:10,slotRounds:10,
 lateRoundExemptionUSD:150_000,internationalSmallBonusUSD:10_000,internationalTradeIncrementUSD:250_000,
 internationalAcquisitionPercent:60,internationalOpens:'01-15',internationalCloses:'12-15',registrationDeadline:'11-01'} as const;
/** MLR 4(c)(1)(A), 2024 published table; 2026 announcement corroborates these weights.
 * These sum to 1,000. They are not a 32-club distribution. */
export const US_OFFICIAL_LOTTERY_WEIGHTS_18=Object.freeze([165,165,165,132,100,75,55,39,27,18,14,11,9,8,6,5,4,2]);
/** User-approved DL1: two additional non-playoff ranks; normalize eligible weights when drawing. */
export const US_EXPANDED_LOTTERY_WEIGHTS_20=Object.freeze([...US_OFFICIAL_LOTTERY_WEIGHTS_18,1,1]);
const integer=(n:number)=>{if(!Number.isSafeInteger(n)||n<0)throw new USRuleError('contract');return n};
const money=(n:number)=>integer(n);

export interface USLotteryEligibility {
 payee:boolean;previousPayee:boolean;previousLottery:boolean;twoYearsAgoLottery:boolean;firstRoundForfeited:boolean;
}
/** A newly non-payee club keeps the one-year transition exception after a payee lottery win. */
export function usLotteryEligible(x:USLotteryEligibility):boolean {
 if(Object.values(x).some(v=>typeof v!=='boolean'))throw new USRuleError('draftState');
 if(x.firstRoundForfeited)return false;
 if(!x.previousLottery)return true;
 return (x.payee||x.previousPayee)&&!x.twoYearsAgoLottery;
}
export interface USLotteryDraw {version:1;seed:string;entries:{club:string;weight:number;eligible:boolean}[];picks:string[];rolls:number[]}
/** Explicit weights permit a user-approved expansion policy without silently extending the table. */
export function drawUSAmateurLottery(seed:string,entries:USLotteryDraw['entries']):USLotteryDraw {
 if(!seed||new Set(entries.map(e=>e.club)).size!==entries.length||entries.some(e=>!e.club||!Number.isFinite(e.weight)||e.weight<0||typeof e.eligible!=='boolean'))throw new USRuleError('draftState');
 const remaining=entries.filter(e=>e.eligible&&e.weight>0).map(e=>({...e}));
 if(remaining.length<6)throw new USRuleError('draftState');
 const random=rng(seed+'|us-amateur-lottery-v1'),picks:string[]=[],rolls:number[]=[];
 for(let i=0;i<6;i++){
  const roll=random(),sum=remaining.reduce((n,e)=>n+e.weight,0);let cursor=roll*sum,index=remaining.length-1;
  for(let j=0;j<remaining.length;j++){cursor-=remaining[j]!.weight;if(cursor<0){index=j;break}}
  rolls.push(roll);picks.push(remaining.splice(index,1)[0]!.club);
 }
 return {version:1,seed,entries:entries.map(e=>({...e})),picks,rolls};
}

export interface USDraftPoolPick {id:string;round:number;slotUSD:number;outcome:'pending'|'signed'|'unsigned'|'passed';bonusUSD?:number}
export interface USDraftPoolAssessment {
 allocatedUSD:number;removedUSD:number;poolUSD:number;chargedUSD:number;paidBonusUSD:number;remainingUSD:number;
 overageUSD:number;taxCents:number;forfeitures:{draftOffset:1|2;round:1|2}[];
}
/** Include all awarded top-ten-round picks, even those unsigned or passed. Undrafted bonuses
 * count against the most recent draft for which the player was eligible, not the signing year. */
export function assessUSDraftPool(picks:readonly USDraftPoolPick[],undraftedBonusesUSD:readonly number[]=[]):USDraftPoolAssessment {
 if(new Set(picks.map(p=>p.id)).size!==picks.length)throw new USRuleError('draftState');
 let allocatedUSD=0,removedUSD=0,chargedUSD=0,paidBonusUSD=0;
 for(const p of picks){
  if(!p.id||!Number.isSafeInteger(p.round)||p.round<1||p.round>20||!['pending','signed','unsigned','passed'].includes(p.outcome))throw new USRuleError('draftState');
  money(p.slotUSD);if(p.round>10&&p.slotUSD!==0)throw new USRuleError('draftState');
  if(p.round<=10){allocatedUSD+=p.slotUSD;if(p.outcome==='unsigned'||p.outcome==='passed')removedUSD+=p.slotUSD}
  if(p.outcome==='signed'){
   if(p.bonusUSD===undefined)throw new USRuleError('contract');
   paidBonusUSD+=money(p.bonusUSD);chargedUSD+=p.round<=10?p.bonusUSD:Math.max(0,p.bonusUSD-150_000);
  }else if(p.bonusUSD!==undefined)throw new USRuleError('contract');
 }
 for(const bonus of undraftedBonusesUSD){paidBonusUSD+=money(bonus);chargedUSD+=Math.max(0,bonus-150_000)}
 const poolUSD=allocatedUSD-removedUSD,overageUSD=Math.max(0,chargedUSD-poolUSD);
 const forfeitures:USDraftPoolAssessment['forfeitures']=[];
 let taxCents=0;
 if(overageUSD>0){
  taxCents=overageUSD*(overageUSD*100<=poolUSD*10?75:100);
  if(overageUSD*100>poolUSD*15)forfeitures.push({draftOffset:1,round:1},{draftOffset:2,round:1});
  else if(overageUSD*100>poolUSD*10)forfeitures.push({draftOffset:1,round:1},{draftOffset:1,round:2});
  else if(overageUSD*100>poolUSD*5)forfeitures.push({draftOffset:1,round:1});
 }
 for(const n of [allocatedUSD,removedUSD,poolUSD,chargedUSD,paidBonusUSD,taxCents])money(n);
 return {allocatedUSD,removedUSD,poolUSD,chargedUSD,paidBonusUSD,remainingUSD:poolUSD-chargedUSD,overageUSD,taxCents,forfeitures};
}

export interface USInternationalRegistration {periodYear:number;registeredOn:string;lateExceptionApprovedOn?:string}
/** Exact local transaction dates; callers with a clock must separately enforce ET opening/closing times. */
export function usInternationalWindow(date:string,registration:USInternationalRegistration):boolean {
 const {periodYear,registeredOn,lateExceptionApprovedOn}=registration;
 if(!Number.isSafeInteger(periodYear)||periodYear<2||periodYear>9999||!validISODate(date)||!validISODate(registeredOn))return false;
 if(Number(date.slice(0,4))!==periodYear||date.slice(5)<'01-15'||date.slice(5)>'12-15'||registeredOn>date)return false;
 const deadline=`${String(periodYear-1).padStart(4,'0')}-11-01`;
 return registeredOn<=deadline||!!lateExceptionApprovedOn&&validISODate(lateExceptionApprovedOn)&&lateExceptionApprovedOn>=registeredOn&&lateExceptionApprovedOn<=date;
}
export function internationalBonusCharge(bonusUSD:number,poolExempt:boolean):number {
 money(bonusUSD);if(typeof poolExempt!=='boolean')throw new USRuleError('contract');
 return poolExempt||bonusUSD<=10_000?0:bonusUSD;
}
export interface USInternationalPool {initialUSD:number;acquiredUSD:number;tradedAwayUSD:number;chargedUSD:number}
function validateInternationalPool(p:USInternationalPool):void {
 // Equal redistribution may leave a fractional dollar. Keep that authority
 // exactly as computed; bonuses and trades remain integer-dollar transactions.
 if(!Number.isFinite(p.initialUSD)||p.initialUSD<0)throw new USRuleError('contract');
 [p.acquiredUSD,p.tradedAwayUSD,p.chargedUSD].forEach(money);
 if(p.acquiredUSD*100>p.initialUSD*60||p.initialUSD+p.acquiredUSD-p.tradedAwayUSD-p.chargedUSD<0)throw new USRuleError('contract');
}
export function remainingUSInternationalPool(p:USInternationalPool):number {
 validateInternationalPool(p);return p.initialUSD+p.acquiredUSD-p.tradedAwayUSD-p.chargedUSD;
}
export function chargeUSInternationalPool(p:USInternationalPool,bonusUSD:number,poolExempt=false):USInternationalPool {
 validateInternationalPool(p);const next={...p,chargedUSD:p.chargedUSD+internationalBonusCharge(bonusUSD,poolExempt)};validateInternationalPool(next);return next;
}
/** Pool-only accounting. A higher transaction layer must verify the signing-period date and
 * permissible consideration; this helper never creates a player trade or a cash-only deal. */
export function transferUSInternationalPool(from:USInternationalPool,to:USInternationalPool,amountUSD:number):{from:USInternationalPool;to:USInternationalPool} {
 const remaining=remainingUSInternationalPool(from);validateInternationalPool(to);money(amountUSD);
 if(amountUSD===0||amountUSD>remaining||(amountUSD%250_000!==0&&amountUSD!==remaining))throw new USRuleError('contract');
 const result={from:{...from,tradedAwayUSD:from.tradedAwayUSD+amountUSD},to:{...to,acquiredUSD:to.acquiredUSD+amountUSD}};
 validateInternationalPool(result.from);validateInternationalPool(result.to);return result;
}

export interface USQOClassification {payee:boolean;cbtPayor:boolean}
/** CBT payor treatment takes precedence over revenue-sharing status. */
export function usQOSigningPenalty(c:USQOClassification):{selectionRanks:number[];internationalUSD:number} {
 if(typeof c.payee!=='boolean'||typeof c.cbtPayor!=='boolean')throw new USRuleError('contract');
 return c.cbtPayor?{selectionRanks:[2,5],internationalUSD:1_000_000}:c.payee?{selectionRanks:[3],internationalUSD:0}:{selectionRanks:[2],internationalUSD:500_000};
}
export function usQOCompensationBand(c:USQOClassification,totalGuaranteeUSD:number):'afterRound1'|'afterCBB'|'afterRound4' {
 money(totalGuaranteeUSD);usQOSigningPenalty(c);
 return c.cbtPayor?'afterRound4':c.payee&&totalGuaranteeUSD>=50_000_000?'afterRound1':'afterCBB';
}
/** The classification is an explicit fact, not a generated revenue or market-size estimate. */
export function nextUSCompetitiveBalanceRound(payee:boolean,last:'A'|'B'|null):'A'|'B'|null {
 if(typeof payee!=='boolean'||last!==null&&last!=='A'&&last!=='B')throw new USRuleError('draftState');
 return payee?(last==='B'?'A':'B'):null;
}
