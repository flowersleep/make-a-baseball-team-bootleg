/** Frozen 2026 QO rules plus QO-A, explicitly adopted 2026-10-29.
 * Ownership, previous offers and the commissioned deadline require saved evidence.
 * No missing history is converted to "never offered". */
import type {Player} from '../../model/types';
import {keepValue} from '../../league/players';
import {validISODate} from './calendar';
import {quoteUSFAPlayer} from './fa-valuation';
import {usQOCompensationBand,usQOSigningPenalty,type USQOClassification} from './amateur-rules';
import type {USFACompensation} from './free-agency';
import {USRuleError} from './types';
export const US_QO_AMOUNT_2026=22_025_000;
export interface USQOEligibilityFacts {
 sixYearFreeAgent:boolean;priorOffer:'never'|'received'|'unknown';
 seasonOpening:string;seasonClosing:string;ownedFrom:string|null;ownershipThrough:string|null;receiptId:string;
 /** Complete transaction evidence can prove an interruption even when no
  * currently owned interval exists. This is different from missing evidence. */
 ownershipInterrupted?:true;
}
export type USQOEligibility='eligible'|'notSixYearFA'|'previousOffer'|'interruptedOwnership'|'unknown';
export function usQOEligibility(f:USQOEligibilityFacts):USQOEligibility {
 if(!f||!f.receiptId||typeof f.sixYearFreeAgent!=='boolean'||!['never','received','unknown'].includes(f.priorOffer)||!validISODate(f.seasonOpening)||!validISODate(f.seasonClosing)||f.seasonOpening>f.seasonClosing||f.ownedFrom!==null&&!validISODate(f.ownedFrom)||f.ownershipThrough!==null&&!validISODate(f.ownershipThrough))throw new USRuleError('contract');
 if(!f.sixYearFreeAgent)return 'notSixYearFA';if(f.priorOffer==='received')return 'previousOffer';
 if(f.ownershipInterrupted!==undefined){if(f.ownershipInterrupted!==true)throw new USRuleError('contract');return 'interruptedOwnership'}
 if(f.priorOffer==='unknown'||f.ownedFrom===null||f.ownershipThrough===null)return 'unknown';
 return f.ownedFrom<=f.seasonOpening&&f.ownershipThrough>=f.seasonClosing?'eligible':'interruptedOwnership';
}
export interface USQOPlayer {
 id:string;clubId:string;facts:USQOEligibilityFacts;eligibility:USQOEligibility;
 publicKeepValue:number;marketAnnualUSD:number;marketUtility:number;loyalty:number;qoUtility:number;
 decision?:{kind:'offer'|'noOffer';date:string;basis:'user'|'QO-A'|'deadline'};
 response?:{kind:'accept'|'decline';date:string;basis:'QO-A'|'signedContract'|'deadline'};
}
export interface USQOSigningReceipt {
 id:string;playerId:string;date:string;fromClub:string;toClub:string;kind:'major'|'minor';guaranteeUSD:number;
 compensation: null|{draftYear:number;awardBand:ReturnType<typeof usQOCompensationBand>;penalty:ReturnType<typeof usQOSigningPenalty>};
}
export interface USQOSession {
 version:1;seed:string;completedYear:number;opens:string;offerDeadline:string;responseDeadline:string;nextDraftDate:string;clockDate:string;
 amountUSD:typeof US_QO_AMOUNT_2026;players:Record<string,USQOPlayer>;signings:USQOSigningReceipt[];
}
export function createUSQOSession(input:{seed:string;completedYear:number;opens:string;offerDeadline:string;responseDeadline:string;nextDraftDate:string;players:{player:Player;clubId:string;facts:USQOEligibilityFacts}[]}):USQOSession {
 const {seed,completedYear,opens,offerDeadline,responseDeadline,nextDraftDate}=input;
 if(!seed||!Number.isSafeInteger(completedYear)||![opens,offerDeadline,responseDeadline,nextDraftDate].every(validISODate)||Number(opens.slice(0,4))!==completedYear||opens>offerDeadline||offerDeadline>=responseDeadline||responseDeadline>=nextDraftDate||Number(nextDraftDate.slice(0,4))!==completedYear+1)throw new USRuleError('calendar');
 const players:USQOSession['players']={};
 for(const {player:p,clubId,facts} of input.players){
  if(!clubId||!p.id||players[p.id]||Number(facts.seasonOpening.slice(0,4))!==completedYear||Number(facts.seasonClosing.slice(0,4))!==completedYear)throw new USRuleError('contract');
  const quote=quoteUSFAPlayer(seed,completedYear+1,p);
  players[p.id]={id:p.id,clubId,facts:structuredClone(facts),eligibility:usQOEligibility(facts),publicKeepValue:keepValue(p,completedYear+1),marketAnnualUSD:quote.price.annualUSD,marketUtility:quote.ask,loyalty:quote.loyalty,qoUtility:US_QO_AMOUNT_2026*(1+quote.loyalty)};
 }
 return {version:1,seed,completedYear,opens,offerDeadline,responseDeadline,nextDraftDate,clockDate:opens,amountUSD:US_QO_AMOUNT_2026,players,signings:[]};
}
function dateOf(s:USQOSession,date:string){validateUSQOSession(s);if(!validISODate(date)||date<s.clockDate)throw new USRuleError('calendar')}
/** A tender reserves its full guaranteed salary. A decision to make no tender can
 * be revised inside the quiet period; an actual tender remains in career history. */
export function chooseUSQO(s:USQOSession,id:string,kind:'offer'|'noOffer',date:string,basis:'user'|'QO-A',budget:{payrollLimitUSD:number;committedUSD:number;minimumRosterReservationUSD:number}):USQOSession {
 dateOf(s,date);const row=s.players[id];
 if(!row||row.decision?.kind==='offer'||date>s.offerDeadline||row.eligibility==='unknown'||!['offer','noOffer'].includes(kind)||!['user','QO-A'].includes(basis)||![budget.payrollLimitUSD,budget.committedUSD,budget.minimumRosterReservationUSD].every(n=>Number.isSafeInteger(n)&&n>=0))throw new USRuleError('contract');
 const reserved=Object.values(s.players).filter(p=>p.id!==id&&p.clubId===row.clubId&&p.decision?.kind==='offer'&&p.response?.kind!=='decline').length*s.amountUSD;
 if(kind==='offer'&&(row.eligibility!=='eligible'||budget.committedUSD+budget.minimumRosterReservationUSD+reserved+s.amountUSD>budget.payrollLimitUSD))throw new USRuleError('contract');
 return {...s,clockDate:date,players:{...s.players,[id]:{...row,decision:{kind,date,basis}}}};
}
export function chooseUSCPUQualifyingOffers(s:USQOSession,clubId:string,date:string,budget:Parameters<typeof chooseUSQO>[5]):USQOSession {
 let next=structuredClone(s);
 for(const p of Object.values(next.players).filter(p=>p.clubId===clubId&&!p.decision).sort((a,b)=>b.publicKeepValue-a.publicKeepValue||a.id.localeCompare(b.id,'en'))){
  if(p.eligibility==='unknown')throw new USRuleError('contract');
  const reserved=Object.values(next.players).filter(p=>p.clubId===clubId&&p.decision?.kind==='offer'&&p.response?.kind!=='decline').length*next.amountUSD;
  const offer=p.eligibility==='eligible'&&p.marketAnnualUSD>=next.amountUSD&&budget.committedUSD+budget.minimumRosterReservationUSD+reserved+next.amountUSD<=budget.payrollLimitUSD;
  next=chooseUSQO(next,p.id,offer?'offer':'noOffer',date,'QO-A',budget);
 }return next;
}
/** QO-A compares the unchanged source quote with the one-year own-club utility.
 * No acceptance odds, new loyalty weight or automatic same-club renewal is added. */
export function answerUSQualifyingOffer(s:USQOSession,id:string,date:string):USQOSession {
 dateOf(s,date);const p=s.players[id];if(!p||p.decision?.kind!=='offer'||p.response||s.signings.some(r=>r.playerId===id)||date<p.decision.date||date>s.responseDeadline)throw new USRuleError('contract');
 return {...s,clockDate:date,players:{...s.players,[id]:{...p,response:{kind:p.qoUtility>=p.marketUtility?'accept':'decline',date,basis:'QO-A'}}}};
}
export function usQOCompensationClearance(s:USQOSession,id:string,toClub:string,date:string):USFACompensation {
 const p=s.players[id];if(!p||!validISODate(date)||!toClub)throw new USRuleError('contract');
 if(p.eligibility==='unknown')return {status:'pending',reason:'QO-history'};
 if(p.response?.kind==='accept')return {status:'pending',reason:'QO-accepted-contract'};
 if(p.eligibility!=='eligible'||date>=s.nextDraftDate||p.clubId===toClub)return {status:'clear'};
 if(!p.decision)return {status:'pending',reason:'QO-club-decision'};
 if(p.decision?.kind!=='offer')return {status:'clear'};
 const signing=s.signings.find(r=>r.playerId===id&&r.toClub===toClub&&r.date===date);
 return signing?{status:'resolved',receiptId:signing.id}:{status:'pending',reason:'QO-compensation-receipt'};
}
/** An accepted outside Major UPC implies declining a pending QO. Actual signings
 * create both sides of the compensation obligation exactly once. */
export function recordUSQOSigning(s:USQOSession,input:{id:string;playerId:string;date:string;toClub:string;kind:'major'|'minor';guaranteeUSD:number;formerClassification:USQOClassification;signingClassification:USQOClassification}):USQOSession {
 dateOf(s,input.date);const p=s.players[input.playerId];
 if(!p||!input.id||!input.toClub||!['major','minor'].includes(input.kind)||!Number.isSafeInteger(input.guaranteeUSD)||input.guaranteeUSD<0||s.signings.some(r=>r.id===input.id||r.playerId===input.playerId)||p.eligibility==='unknown'||p.response?.kind==='accept'||input.toClub!==p.clubId&&input.date<=s.offerDeadline)throw new USRuleError('contract');
 const applicable=p.decision?.kind==='offer'&&input.toClub!==p.clubId&&input.kind==='major'&&input.date<s.nextDraftDate;
 const receipt:USQOSigningReceipt={id:input.id,playerId:p.id,date:input.date,fromClub:p.clubId,toClub:input.toClub,kind:input.kind,guaranteeUSD:input.guaranteeUSD,compensation:applicable?{draftYear:s.completedYear+1,awardBand:usQOCompensationBand(input.formerClassification,input.guaranteeUSD),penalty:usQOSigningPenalty(input.signingClassification)}:null};
 const player=p.decision?.kind==='offer'&&!p.response?{...p,response:{kind:'decline' as const,date:input.date,basis:'signedContract' as const}}:p;
 return {...s,clockDate:input.date,players:{...s.players,[p.id]:player},signings:[...s.signings,receipt]};
}
/** These are explicit saved deadline events, never an inference from absent records. */
export function expireUSQOWindows(s:USQOSession,date:string):USQOSession {
 dateOf(s,date);const next=structuredClone(s);next.clockDate=date;
 for(const p of Object.values(next.players)){
  if(p.eligibility==='unknown')continue;
  if(!p.decision&&date>s.offerDeadline)p.decision={kind:'noOffer',date:s.offerDeadline,basis:'deadline'};
  if(p.decision?.kind==='offer'&&!p.response&&date>s.responseDeadline)p.response={kind:'decline',date:s.responseDeadline,basis:'deadline'};
 }validateUSQOSession(next);return next;
}
export function validateUSQOSession(s:USQOSession):void {
 if(!s||s.version!==1||!s.seed||!Number.isSafeInteger(s.completedYear)||s.amountUSD!==US_QO_AMOUNT_2026||![s.opens,s.offerDeadline,s.responseDeadline,s.nextDraftDate,s.clockDate].every(validISODate)||s.opens>s.offerDeadline||s.offerDeadline>=s.responseDeadline||s.responseDeadline>=s.nextDraftDate||s.clockDate<s.opens||Number(s.opens.slice(0,4))!==s.completedYear||!s.players||!Array.isArray(s.signings)||new Set(s.signings.map(r=>r.id)).size!==s.signings.length||new Set(s.signings.map(r=>r.playerId)).size!==s.signings.length)throw new USRuleError('contract');
 for(const [id,p] of Object.entries(s.players)){
  if(p.id!==id||!p.clubId||usQOEligibility(p.facts)!==p.eligibility||![p.publicKeepValue,p.marketAnnualUSD,p.marketUtility,p.loyalty,p.qoUtility].every(Number.isFinite)||p.marketAnnualUSD<780000||p.marketUtility<=0||p.loyalty<0||p.qoUtility!==s.amountUSD*(1+p.loyalty))throw new USRuleError('contract');
  const d=p.decision,r=p.response;
  if(d&&(!['offer','noOffer'].includes(d.kind)||!['user','QO-A','deadline'].includes(d.basis)||!validISODate(d.date)||d.date<s.opens||d.date>s.offerDeadline||d.date>s.clockDate||d.kind==='offer'&&p.eligibility!=='eligible'||d.basis==='deadline'&&d.kind!=='noOffer'))throw new USRuleError('contract');
  if(r&&(d?.kind!=='offer'||!['accept','decline'].includes(r.kind)||!['QO-A','signedContract','deadline'].includes(r.basis)||!validISODate(r.date)||r.date<d.date||r.date>s.clockDate||r.basis==='QO-A'&&(r.date>s.responseDeadline||r.kind!==(p.qoUtility>=p.marketUtility?'accept':'decline'))||r.basis!=='QO-A'&&r.kind!=='decline'))throw new USRuleError('contract');
 }
 for(const r of s.signings){
  const p=s.players[r.playerId];if(!r.id||!p||r.fromClub!==p.clubId||!r.toClub||!validISODate(r.date)||r.date<s.opens||r.date>s.clockDate||!['major','minor'].includes(r.kind)||!Number.isSafeInteger(r.guaranteeUSD)||r.guaranteeUSD<0||r.compensation&&(r.compensation.draftYear!==s.completedYear+1||p.decision?.kind!=='offer'||p.response?.kind!=='decline'||r.kind!=='major'||r.toClub===r.fromClub||r.date>=s.nextDraftDate))throw new USRuleError('contract');
 }
}
