/** One game-clock transaction for selection, negotiation, first contracts and
 * due calendar events. This is shared by the worker, UI and integration audit. */
import {rng} from '../../draftroom';
import {scoreDraftProspect} from '../../league/offseason';
import type {USPlayingState} from './state';
import {USRuleError} from './types';
import {nextUSRecruitmentEvent,acknowledgeUSRecruitmentEventsInPlace,type USRecruitmentYear} from './recruitment-calendar';
import {availableUSAmateurProspects,pickUSAmateur,offerUSAmateurBonus,acceptUSCPUAmateurDemand,finalizeUSAmateurSigning,expireUSAmateurNegotiations,closeUSAmateurDraft,type USAmateurDraftSession} from './draft-session';
import {submitUSInternationalOffer,withdrawUSInternationalOffer,closeUSInternationalSession} from './international-session';
import {assertUSRecruitmentClock,commitUSFirstSigningInPlace,releaseUSMinorInPlace,chooseUSRecruitmentPlacement} from './recruitment-transactions';
import {usCashBalance} from './cash-ledger';
import {advanceUSInternationalRoundInPlace} from './international-ai';
import {enrollUSUnsignedProspect} from './academic-records';
import {copyUSLiveState} from './live-copy';
import {openUSLiveInternationalYear} from './live-recruitment-year';
import {buildUSLiveDraftOrder} from './live-draft-order';
import {openUSAmateurRecruitmentDraft} from './recruitment-stages';
import {settleUSLiveDraftPool} from './live-draft-pool';
import {collectUSReturningDraftSupply} from './returning-draft-supply';
export type USRecruitmentAction={type:'recruitment';sourceYear:number;command:
 |{kind:'advance'}|{kind:'pick';id:string|null}|{kind:'draftOffer';id:string;bonusUSD:number}|{kind:'draftSign';id:string}
 |{kind:'internationalOffer';id:string;bonusUSD:number}|{kind:'internationalWithdraw';id:string}|{kind:'minorRelease';id:string}};
export function chooseUSSourceDraftProspect(s:USPlayingState,d:USAmateurDraftSession,club:string):string|null {
 const r=rng(`${s.seed}|draft-picks|${d.year}|${d.next+1}`),counts:Record<string,number>={};
 const unsigned=Object.values(d.talks).filter(t=>t.status!=='signed'&&t.status!=='expired'&&d.slots.find(slot=>slot.id===t.slotId)?.clubId===club).map(t=>d.prospects[t.playerId]!.player);
 for(const p of [...s.personnel.rights[club]!.map(id=>s.personnel.players[id]!),...unsigned])counts[p.role]=(counts[p.role]??0)+1;
 let best:string|null=null,value=-Infinity;
 for(const id of availableUSAmateurProspects(d)){const n=scoreDraftProspect(d.prospects[id]!.player,counts,r);if(n>value){best=id;value=n}}
 return best;
}
function signDraft(s:USPlayingState,y:USRecruitmentYear,id:string,cpu:boolean):boolean {
 let d=y.draft!;const t=d.talks[id],slot=d.slots.find(p=>p.id===t?.slotId);if(!t||!slot||t.status!=='accepted')throw new USRuleError('contract');
 const club=slot.clubId,owned=s.personnel.rights[club]!,plan=cpu?chooseUSRecruitmentPlacement(s,club,d.prospects[id]!.player):owned.length<175?{level:'Rookie' as const,releaseUSD:0}:null;
 const cash=Math.max(0,usCashBalance(s.records!.budget!.cash,club));
 if(!plan||cash<t.acceptedUSD!+plan.releaseUSD)return false;
 const result=finalizeUSAmateurSigning(d,club,id,s.date!,{availableCashUSD:cash-plan.releaseUSD,ownedCount:owned.length-Number('releaseId'in plan&&!!plan.releaseId),maximumOwned:175,level:plan.level});
 if('releaseId'in plan&&plan.releaseId)releaseUSMinorInPlace(s,plan.releaseId,true);
 commitUSFirstSigningInPlace(s,result.signing);y.draft=result.session;return true;
}
export function advanceUSRecruitment(source:USPlayingState,action:USRecruitmentAction):USPlayingState {
 // Selection/offers do not change players, cash, payroll or played games. A
 // winter facade performs additional mutations after this function returns,
 // so it retains the full isolated copy even for a negotiation-only command.
 const choiceOnly=!source.winter&&['pick','draftOffer','internationalOffer','internationalWithdraw'].includes(action.command.kind);
 const s=choiceOnly?{...source,recruitment:structuredClone(source.recruitment)}:copyUSLiveState(source);
 const date=assertUSRecruitmentClock(s),y=s.recruitment?.years[action.sourceYear];if(!y)throw new USRuleError('calendar');
 const command=action.command,club=s.userClub;
 if(command.kind==='pick'){
  if(!y.draft)throw new USRuleError('draftState');y.draft=pickUSAmateur(y.draft,club,command.id,date);
 }else if(command.kind==='draftOffer'){
  if(!y.draft)throw new USRuleError('draftState');y.draft=offerUSAmateurBonus(y.draft,club,command.id,command.bonusUSD,date,'normal');
 }else if(command.kind==='draftSign'){
  if(!y.draft||y.draft.slots.find(slot=>slot.id===y.draft!.talks[command.id]?.slotId)?.clubId!==club||!signDraft(s,y,command.id,false))throw new USRuleError('contract');
 }else if(command.kind==='internationalOffer'){
  if(!y.international)throw new USRuleError('contract');y.international=submitUSInternationalOffer(y.international,club,command.id,command.bonusUSD,date,'normal',Math.max(0,usCashBalance(s.records!.budget!.cash,club)));
 }else if(command.kind==='internationalWithdraw'){
  if(!y.international)throw new USRuleError('contract');y.international=withdrawUSInternationalOffer(y.international,club,command.id,date);
 }else if(command.kind==='minorRelease'){
  if(s.personnel.contracts[command.id]?.clubId!==club)throw new USRuleError('clubs');releaseUSMinorInPlace(s,command.id);
 }else{
  const next=nextUSRecruitmentEvent(s.recruitment!);if(next?.date!==date)throw new USRuleError('calendar');
  if(next.events.some(e=>e.sourceYear===y.year&&e.kind==='internationalOpens')){openUSLiveInternationalYear(s,y.year);return s;}
  if(next.events.some(e=>e.sourceYear===y.year&&e.kind==='draftOpens')){
   const returning=collectUSReturningDraftSupply(s.recruitment!,date,new Set(Object.keys(s.records!.entries)));
   s.recruitment!.years[y.year]=openUSAmateurRecruitmentDraft(y,s.seed,buildUSLiveDraftOrder(s,y.year),returning);return s;
  }
  // Resolve a final negotiation before acknowledging the same-day signing deadline.
  if(next.events.some(e=>e.sourceYear===y.year&&e.kind==='internationalRound')){
   advanceUSInternationalRoundInPlace(s,y);return s;
  }
  if(y.draft&&!y.draft.closed){
   while(y.draft.slots[y.draft.next]?.date===date&&y.draft.slots[y.draft.next]?.clubId!==club){
    const slot=y.draft.slots[y.draft.next]!,id=chooseUSSourceDraftProspect(s,y.draft,slot.clubId);
    y.draft=pickUSAmateur(y.draft,slot.clubId,id,date);
    if(id){y.draft=acceptUSCPUAmateurDemand(y.draft,slot.clubId,id,date);signDraft(s,y,id,true);}
   }
   // An earlier unaffordable rookie can still sign before his actual deadline.
   for(const [id,t] of Object.entries(y.draft.talks))if(t.status==='accepted'&&date<=y.draft.prospects[id]!.signingDeadline&&y.draft.slots.find(slot=>slot.id===t.slotId)?.clubId!==club)signDraft(s,y,id,true);
  }
  const acknowledgements:string[]=[];
  for(const event of next.events.filter(e=>e.sourceYear===y.year)){
   // All changes are on this transaction's private calendar; acknowledge the
   // same-day deadlines together after applying their other due events.
   const current=s.recruitment!.years[event.sourceYear]!;
   if(event.kind==='draftExpiry'&&current.draft&&!current.draft.closed)current.draft=expireUSAmateurNegotiations(current.draft,date);
   else if(event.kind==='internationalExpiry'&&current.international&&!current.international.closed)current.international=closeUSInternationalSession(current.international,date);
   else if(event.kind==='academicEnrollment'){
    if(!current.evidence||current.academicProcessedOn)throw new USRuleError('calendar');
    for(const [id,r] of Object.entries(current.evidence.academics))current.evidence.academics[id]=enrollUSUnsignedProspect(r,date,!s.records!.entries[id]&&current.draft?.talks[id]?.status!=='signed');
    current.academicProcessedOn=date;
   }
   else if(event.kind==='draftDeadline'||event.kind==='internationalDeadline'){
    // Date acknowledgements are user actions; a deadline remains usable for
    // the whole day, and the following day's expiry makes it unavailable.
    const still=nextUSRecruitmentEvent(s.recruitment!);
    if(still?.events.some(e=>e.id===event.id))acknowledgements.push(event.id);
   }
  }
  if(acknowledgements.length)acknowledgeUSRecruitmentEventsInPlace(s.recruitment!,acknowledgements,date);
 }
 const updated=s.recruitment!.years[action.sourceYear]!;
 if(updated.draft&&!updated.draft.closed&&updated.draft.next===updated.draft.slots.length&&Object.values(updated.draft.talks).every(t=>t.status==='signed'||t.status==='expired'))updated.draft=closeUSAmateurDraft(updated.draft,date);
 if(command.kind==='advance'){
  const next=nextUSRecruitmentEvent(s.recruitment!);
  for(const e of next?.date===date?next.events.filter(e=>e.sourceYear===action.sourceYear):[]){if(e.kind==='draftPoolInitial'||e.kind==='draftPoolFinal')settleUSLiveDraftPool(s,e.sourceYear,e.kind==='draftPoolInitial'?'initial':'final');}
 }
 return s;
}
