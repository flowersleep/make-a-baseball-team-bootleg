/** Read-only eligibility review of previously offered domestic candidates.
 * Q-rem records survive across classes. This does not choose a supply policy,
 * grow/retire an unsigned player, enroll a student, or create draft rights. */
import type {USRecruitmentCalendar} from './recruitment-calendar';
import type {USEntryEligibility} from './entry-eligibility';
import {assessUSAcademicDraft} from './academic-records';
import {validISODate} from './calendar';
import {USRuleError} from './types';

export interface USReturningDraftAssessment {
 playerId:string;firstDraftYear:number;lastDraftYear:number;assessedFor:string;
 status:'signed'|'rightsActive'|'missingAcademicRecord'|'eligible'|'notEligible';
 eligibility?:USEntryEligibility;yearsRemaining?:number;
}

/** Professional IDs must include former/released/retired players, not just the
 * current organization. Once signed, an old amateur snapshot cannot re-enter. */
export function assessUSReturningDraftCandidates(calendar:USRecruitmentCalendar,draftDate:string,professionalIds:ReadonlySet<string>):USReturningDraftAssessment[] {
 if(calendar.version!==1||!validISODate(draftDate))throw new USRuleError('calendar');
 const year=Number(draftDate.slice(0,4)),years=Object.values(calendar.years).filter(y=>y.year<year).sort((a,b)=>a.year-b.year);
 const signed=new Set(professionalIds),seen=new Map<string,{first:number;last:typeof years[number]}>();
 for(const y of Object.values(calendar.years)){
  for(const [id,t] of Object.entries(y.draft?.talks??{}))if(t.status==='signed'&&t.signedOn&&t.signedOn<=draftDate)signed.add(id);
  for(const [id,t] of Object.entries(y.international?.signed??{}))if(t.date<=draftDate)signed.add(id);
 }
 for(const y of years)for(const id of Object.keys(y.draft?.prospects??{}))seen.set(id,{first:seen.get(id)?.first??y.year,last:y});
 return [...seen].sort(([a],[b])=>a.localeCompare(b,'en')).map(([id,{first,last}])=>{
  const p=last.draft!.prospects[id]!,talk=last.draft!.talks[id];
  const base={playerId:id,firstDraftYear:first,lastDraftYear:last.year,assessedFor:draftDate};
  if(signed.has(id))return {...base,status:'signed'};
  // An offer refused by the player does not itself extinguish exclusive rights.
  if(talk&&talk.status!=='expired'&&p.signingDeadline>=draftDate)return {...base,status:'rightsActive'};
  const academic=last.evidence?.academics[id];
  if(!academic)return {...base,status:'missingAcademicRecord'};
  if(academic.playerId!==id||academic.createdYear>last.year)throw new USRuleError('contract');
  const assessment=assessUSAcademicDraft(academic,p.eligibility,p.player.birthday,draftDate);
  return {...base,status:assessment.eligible?'eligible':'notEligible',eligibility:assessment.eligibility,yearsRemaining:assessment.yearsRemaining};
 });
}
