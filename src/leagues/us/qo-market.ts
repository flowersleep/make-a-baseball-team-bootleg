/** Dated QO actions and the source FA market form one transaction. A draft
 * compensation receipt is committed only if the corresponding contract is signed. */
import {answerUSQualifyingOffer,recordUSQOSigning,usQOCompensationClearance,validateUSQOSession,type USQOSession} from './qualifying-offers';
import {applyUSQOAcceptedContracts,type USQOContractReceipt} from './qo-contracts';
import {advanceUSOffseasonMarket,usOffseasonMarketDate,type USOffseasonSession} from './offseason-session';
import {resolveUSFACompensation,usFADate,validateUSFAMarket,type USFAMarket,type USFASigningGate} from './free-agency';
import type {USQOClassification} from './amateur-rules';
import type {USPersonnel,USDContract} from './personnel';
import type {USAnnualContractBook} from './annual-contracts';
import {consumeUSPayrollReservation} from './payroll-reservations';
import {USRuleError} from './types';

export function usQOMarketReservations(q:USQOSession):NonNullable<USFAMarket['qualifyingOfferReservations']> {
 validateUSQOSession(q);
 return Object.fromEntries(Object.values(q.players).filter(p=>p.decision?.kind==='offer'&&!p.response&&!q.signings.some(s=>s.playerId===p.id)).map(p=>[p.id,{clubId:p.clubId,annualUSD:q.amountUSD}]));
}

/** A saved QO can be accepted after the annual batch has released the player.
 * The reserved place and salary make this safe even while other FA bids are open. */
export function answerUSMarketQualifyingOffers(input:{personnel:USPersonnel;session:USOffseasonSession;qo:USQOSession;date:string;releasedContracts:Record<string,USDContract>;receipts:readonly USQOContractReceipt[]}):{personnel:USPersonnel;session:USOffseasonSession;qo:USQOSession;receipts:USQOContractReceipt[]} {
 let q=structuredClone(input.qo);const session=structuredClone(input.session),m=session.market;
 if(session.stage!=='freeAgency'||!m||input.date!==q.responseDeadline||usFADate(m)<input.date)throw new USRuleError('calendar');
 for(const p of Object.values(q.players))if(p.decision?.kind==='offer'&&!p.response)q=answerUSQualifyingOffer(q,p.id,input.date);
 const accepted=applyUSQOAcceptedContracts(input.personnel,q,input.receipts,input.releasedContracts);
 for(const receipt of accepted.receipts){
  const t=m.talks[receipt.playerId],reservation=m.qualifyingOfferReservations?.[receipt.playerId];
  if(!t||t.signed||t.unsigned||reservation?.clubId!==receipt.clubId||reservation.annualUSD!==receipt.annualUSD)throw new USRuleError('contract');
  const offer={years:1,annualUSD:receipt.annualUSD,bonusUSD:0,noTrade:false};
  t.signed={clubId:receipt.clubId,date:receipt.date,round:m.round,offer};
  m.decisions.push({round:m.round,date:receipt.date,id:t.id,clubId:receipt.clubId,kind:'signed',offer});
  const b=m.budgets[receipt.clubId]!;b.committedPayroll[receipt.salaryYear]=(b.committedPayroll[receipt.salaryYear]??0)+receipt.annualUSD;
  consumeUSPayrollReservation(b.rosterMinimumReservations,receipt.salaryYear);
 }
 m.qualifyingOfferReservations=usQOMarketReservations(q);
 for(const kind of ['pendingCompensation','pendingRoster'] as const){if(m[kind]){m[kind]=m[kind]!.filter(id=>!m.talks[id]!.signed);if(!m[kind]!.length)delete m[kind]}}
 validateUSFAMarket(m);return {personnel:accepted.personnel,session,qo:q,receipts:accepted.receipts};
}

export function advanceUSQOOffseasonMarket(input:{personnel:USPersonnel;book:USAnnualContractBook;session:USOffseasonSession;qo:USQOSession;classifications:Record<string,USQOClassification>;assignmentGate?:USFASigningGate}):ReturnType<typeof advanceUSOffseasonMarket>&{qo:USQOSession} {
 let q=structuredClone(input.qo),session=structuredClone(input.session);
 const m=session.market;if(!m)throw new USRuleError('contract');const date=usOffseasonMarketDate(session);
 if(date<q.clockDate||Object.values(q.players).some(p=>p.decision?.kind==='offer'&&!p.response)&&date>q.responseDeadline)throw new USRuleError('calendar');
 m.qualifyingOfferReservations=usQOMarketReservations(q);
 for(const t of Object.values(m.talks))if(q.players[t.id]&&!t.postContractRelease&&!t.signed&&!t.unsigned)for(const club of Object.keys(m.budgets))t.compensation[club]=usQOCompensationClearance(q,t.id,club,date);
 let result=advanceUSOffseasonMarket(input.personnel,input.book,session,input.assignmentGate);
 // A QO signing has a computable mandatory draft consequence. Resolve only that
 // gate; unknown eligibility and actual roster work stay explicitly blocked.
 const intents=new Map<string,{clubId:string;receiptId:string}>();
 for(const blocked of result.blocked){
  if(blocked.reason!=='QO-compensation-receipt')continue;
  const t=result.session.market!.talks[blocked.id]!,p=q.players[t.id],offer=t.offers[blocked.clubId];
  if(!p||!offer||!input.classifications[p.clubId]||!input.classifications[blocked.clubId])throw new USRuleError('contract');
  const receiptId=`qo-signing:${q.completedYear}:${t.id}:${date}`;
  intents.set(t.id,{clubId:blocked.clubId,receiptId});result.session.market=resolveUSFACompensation(result.session.market!,t.id,blocked.clubId,receiptId);
 }
 if(intents.size)result=advanceUSOffseasonMarket(result.personnel,result.book,result.session,input.assignmentGate);
 for(const t of Object.values(result.session.market!.talks)){
  const p=q.players[t.id],signed=t.signed;if(!p||t.postContractRelease||!signed||signed.date!==date||q.signings.some(r=>r.playerId===t.id)||p.response?.kind==='accept')continue;
  if(!input.classifications[p.clubId]||!input.classifications[signed.clubId])throw new USRuleError('contract');
  q=recordUSQOSigning(q,{id:intents.get(t.id)?.receiptId??`qo-signing:${q.completedYear}:${t.id}:${date}`,playerId:t.id,date,toClub:signed.clubId,kind:'major',guaranteeUSD:signed.offer.annualUSD*signed.offer.years+signed.offer.bonusUSD,formerClassification:input.classifications[p.clubId]!,signingClassification:input.classifications[signed.clubId]!});
 }
 for(const [id,intent] of intents)if(!result.session.market!.talks[id]!.signed){
  // A full roster can still prevent the contemplated contract. Discard its
  // proposed clearance; no completed compensation is persisted for that offer.
  const market=result.session.market!;market.talks[id]!.compensation[intent.clubId]={status:'pending',reason:'QO-compensation-receipt'};
  market.decisions=market.decisions.filter(d=>!(d.kind==='compensationResolved'&&d.receiptId===intent.receiptId));
 }
 result.session.market!.qualifyingOfferReservations=usQOMarketReservations(q);validateUSFAMarket(result.session.market!);
 return {...result,qo:q};
}
