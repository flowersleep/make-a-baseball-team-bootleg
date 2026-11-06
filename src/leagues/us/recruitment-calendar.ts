/** Recruitment events share the game clock. Keeping sessions by source year
 * preserves graduates' negotiation rights into the following July. */
import {addCalendarDays,validISODate} from './calendar';
import {checkUSAmateurDraft,usAmateurDraftPool,type USAmateurDraftSession} from './draft-session';
import {checkUSInternationalSession,type USInternationalSession} from './international-session';
import {USRuleError} from './types';
import {validateUSRecruitmentEvidence,type USRecruitmentEvidence} from './recruitment-evidence';
import {validateUSInternationalNegotiationCalendar,type USInternationalNegotiationCalendar} from './international-calendar';
import {validateUSInternationalAI,type USInternationalAI} from './international-ai';
import {validateUSInternationalRecruitmentEvidence,type USInternationalRecruitmentEvidence} from './recruitment-stages';
import {usDraftPoolAccountingDates,type USDraftPoolAccounting} from './draft-pool-accounting';
import {validateUSDraftPoolAccounting} from './live-draft-pool';
import {validateUSReturningDraftHistory} from './returning-draft-supply';
export interface USRecruitmentYear {
 year:number;draftDates:[string,string];internationalWindow:{opens:string;closes:string};
 draft?:USAmateurDraftSession;international?:USInternationalSession;acknowledged:string[];
 evidence?:USRecruitmentEvidence;
 internationalEvidence?:USInternationalRecruitmentEvidence;
 internationalNegotiations?:USInternationalNegotiationCalendar;
 internationalAI?:USInternationalAI;
 academicProcessedOn?:string;
 poolAccounting?:{initial?:USDraftPoolAccounting;final?:USDraftPoolAccounting};
}
export interface USRecruitmentCalendar {version:1;years:Record<number,USRecruitmentYear>}
export type USRecruitmentEventKind='draftOpens'|'draftPick'|'draftDeadline'|'draftExpiry'|'draftPoolInitial'|'draftPoolFinal'|'academicEnrollment'|'internationalOpens'|'internationalRound'|'internationalDeadline'|'internationalExpiry';
export interface USRecruitmentEvent {id:string;sourceYear:number;date:string;kind:USRecruitmentEventKind;playerId?:string;clubId?:string}
const earliest=(events:USRecruitmentEvent[])=>{const date=events.map(e=>e.date).sort()[0];return date?{date,events:events.filter(e=>e.date===date).sort((a,b)=>a.id.localeCompare(b.id,'en'))}:null};
export function nextUSAmateurEvent(s:USAmateurDraftSession,acknowledged:readonly string[]=[]):ReturnType<typeof earliest> {
 if(s.closed)return null;
 const events:USRecruitmentEvent[]=[],slot=s.slots[s.next];
 if(slot)events.push({id:`draft-pick:${s.year}:${slot.id}`,sourceYear:s.year,date:slot.date,kind:'draftPick',clubId:slot.clubId});
 for(const [id,t] of Object.entries(s.talks)){
  if(['signed','expired'].includes(t.status))continue;
  const deadline=s.prospects[id]!.signingDeadline,eventId=`draft-deadline:${s.year}:${id}`;
  if(!acknowledged.includes(eventId))events.push({id:eventId,sourceYear:s.year,date:deadline,kind:'draftDeadline',playerId:id});
  events.push({id:`draft-expiry:${s.year}:${id}`,sourceYear:s.year,date:addCalendarDays(deadline,1),kind:'draftExpiry',playerId:id});
 }return earliest(events);
}
export function validateUSRecruitmentCalendar(c:USRecruitmentCalendar):void {
 if(!c||c.version!==1||!c.years)throw new USRuleError('calendar');
 for(const [key,y] of Object.entries(c.years)){
  if(!Number.isSafeInteger(y.year)||String(y.year)!==key||!Array.isArray(y.draftDates)||y.draftDates.length!==2||!y.draftDates.every(validISODate)||y.draftDates[0]>=y.draftDates[1]||y.draftDates.some(d=>Number(d.slice(0,4))!==y.year)||!y.internationalWindow||!validISODate(y.internationalWindow.opens)||!validISODate(y.internationalWindow.closes)||y.internationalWindow.opens>y.internationalWindow.closes||Number(y.internationalWindow.opens.slice(0,4))!==y.year||Number(y.internationalWindow.closes.slice(0,4))!==y.year||!Array.isArray(y.acknowledged)||new Set(y.acknowledged).size!==y.acknowledged.length||y.acknowledged.some(id=>typeof id!=='string'||!id))throw new USRuleError('calendar');
  if(y.draft&&(y.draft.year!==y.year||!checkUSAmateurDraft(y.draft)||y.draft.slots.some(s=>!y.draftDates.includes(s.date))))throw new USRuleError('draftState');
  if(y.international&&(y.international.year!==y.year||!checkUSInternationalSession(y.international)))throw new USRuleError('contract');
  if(y.internationalNegotiations){
   validateUSInternationalNegotiationCalendar(y.internationalNegotiations);
   if(!y.international||y.internationalNegotiations.year!==y.year||y.internationalNegotiations.completed.some(d=>d>y.international!.clockDate)||y.international.closed&&y.internationalNegotiations.completed.length!==y.internationalNegotiations.dates.length)throw new USRuleError('calendar');
  }
  validateUSRecruitmentEvidence(y);
  validateUSReturningDraftHistory(c,y.year);
  validateUSInternationalRecruitmentEvidence(y);
  if(y.academicProcessedOn!==undefined&&(!y.evidence||y.academicProcessedOn!==`${y.year}-09-01`))throw new USRuleError('calendar');
  if(y.internationalAI)validateUSInternationalAI(y.internationalAI,y);
  if(y.poolAccounting){
   if(!y.draft)throw new USRuleError('draftState');
   for(const stage of ['initial','final'] as const){const r=y.poolAccounting[stage];if(r){
    if(r.sourceYear!==y.year||r.stage!==stage||JSON.stringify(r.clubs.map(c=>c.id))!==JSON.stringify(y.draft.clubs)||stage==='final'&&(!y.draft.closed||r.clubs.some(c=>JSON.stringify(c.assessment)!==JSON.stringify(usAmateurDraftPool(y.draft!,c.id)))))throw new USRuleError('draftState');
    validateUSDraftPoolAccounting(r,y.draft.ordinaryDeadline,`${y.year+1}-07-11`,stage==='final'?y.poolAccounting.initial:undefined);
   }}
  }
  const allowedAcknowledgements=new Set<string>([
   ...Object.keys(y.draft?.talks??{}).map(id=>`draft-deadline:${y.year}:${id}`),
   ...(y.international?[`international-deadline:${y.year}`]:[]),
  ]);
  if(y.acknowledged.some(id=>!allowedAcknowledgements.has(id)))throw new USRuleError('calendar');
  // The signing session uses the frozen January15–December15 international window.
  // A second calendar must not let the simulation skip or extend those deadlines.
  if(y.internationalWindow.opens!==`${y.year}-01-15`||y.internationalWindow.closes!==`${y.year}-12-15`)throw new USRuleError('calendar');
 }
}
/** Read-only: a missed event keeps its original date and cannot be silently moved
 * forward to a later game. The coordinator must handle it before advancing. */
export function nextUSRecruitmentEvent(c:USRecruitmentCalendar):ReturnType<typeof earliest> {
 const events:USRecruitmentEvent[]=[];
 for(const y of Object.values(c.years)){
  if(y.draft&&y.poolAccounting){const dates=usDraftPoolAccountingDates(y.draft.ordinaryDeadline,`${y.year+1}-07-11`);for(const stage of ['initial','final'] as const)if(!y.poolAccounting[stage])events.push({id:`draft-pool-${stage}:${y.year}`,sourceYear:y.year,date:dates[stage],kind:stage==='initial'?'draftPoolInitial':'draftPoolFinal'});}
  if(y.evidence&&!y.academicProcessedOn)events.push({id:`academic-enrollment:${y.year}`,sourceYear:y.year,date:`${y.year}-09-01`,kind:'academicEnrollment'});
  if(!y.draft)events.push({id:`draft-open:${y.year}`,sourceYear:y.year,date:y.draftDates[0],kind:'draftOpens'});
  else{const next=nextUSAmateurEvent(y.draft,y.acknowledged);if(next)events.push(...next.events)}
  if(!y.international)events.push({id:`international-open:${y.year}`,sourceYear:y.year,date:y.internationalWindow.opens,kind:'internationalOpens'});
  else if(!y.international.closed){
   const round=y.internationalNegotiations?.dates[y.internationalNegotiations.completed.length];
   if(round)events.push({id:`international-round:${y.year}:${round}`,sourceYear:y.year,date:round,kind:'internationalRound'});
   const id=`international-deadline:${y.year}`;
   if(!y.acknowledged.includes(id))events.push({id,sourceYear:y.year,date:y.internationalWindow.closes,kind:'internationalDeadline'});
   events.push({id:`international-expiry:${y.year}`,sourceYear:y.year,date:addCalendarDays(y.internationalWindow.closes,1),kind:'internationalExpiry'});
  }
 }return earliest(events);
}
export function acknowledgeUSRecruitmentEvent(c:USRecruitmentCalendar,eventId:string,date:string):USRecruitmentCalendar {
 const next=structuredClone(c);acknowledgeUSRecruitmentEventsInPlace(next,[eventId],date);return next;
}
/** For an already isolated game transaction only. Validate the whole batch
 * before writing, so one invalid deadline never leaves a partial acknowledgement.
 * Deadlines still refer to the exact current date; no event is moved or skipped. */
export function acknowledgeUSRecruitmentEventsInPlace(c:USRecruitmentCalendar,eventIds:readonly string[],date:string):void {
 validateUSRecruitmentCalendar(c);const due=nextUSRecruitmentEvent(c);
 if(!eventIds.length||new Set(eventIds).size!==eventIds.length||due?.date!==date)throw new USRuleError('calendar');
 const events=eventIds.map(id=>due.events.find(e=>e.id===id));
 if(events.some(e=>!e||!['draftDeadline','internationalDeadline'].includes(e.kind)))throw new USRuleError('calendar');
 for(const e of events)c.years[e!.sourceYear]!.acknowledged.push(e!.id);
}
