/** N-new appends eligible archived amateurs without regenerating their bodies,
 * abilities, identities or academic histories. This is not a contract. */
import type {USRecruitmentCalendar} from './recruitment-calendar';
import type {USAmateurProspect} from './draft-session';
import type {USAcademicRecord} from './academic-records';
import {assessUSReturningDraftCandidates,type USReturningDraftAssessment} from './returning-draft-candidates';
import {usAmateurLastSigningDate} from './amateur-deadlines';
import {USRuleError} from './types';
export interface USReturningDraftSupply {
 policy:'N-new';assessments:USReturningDraftAssessment[];
 prospects:USAmateurProspect[];academics:Record<string,USAcademicRecord>;
}
export function collectUSReturningDraftSupply(calendar:USRecruitmentCalendar,draftDate:string,professionalIds:ReadonlySet<string>):USReturningDraftSupply {
 const assessments=assessUSReturningDraftCandidates(calendar,draftDate,professionalIds),year=Number(draftDate.slice(0,4));
 const result:USReturningDraftSupply={policy:'N-new',assessments,prospects:[],academics:{}};
 for(const a of assessments){
  if(a.status==='missingAcademicRecord')throw new USRuleError('draftState');
  if(a.status!=='eligible')continue;
  const previous=calendar.years[a.lastDraftYear]!,p=previous.draft!.prospects[a.playerId]!,academic=previous.evidence!.academics[a.playerId]!;
  if(!a.eligibility||a.yearsRemaining===undefined)throw new USRuleError('draftState');
  const priorSelectingClubs=[...new Set(Object.values(calendar.years).filter(y=>y.year<year).flatMap(y=>{const t=y.draft?.talks[a.playerId],slot=t?y.draft!.slots.find(s=>s.id===t.slotId):undefined;return slot?[slot.clubId]:[]}))];
  result.prospects.push({...structuredClone(p),priorSelectingClubs,reselectionConsentedClubs:[],eligibility:structuredClone(a.eligibility),signingDeadline:usAmateurLastSigningDate({selected:true,collegeEligibilityExhausted:a.yearsRemaining===0,ordinaryDeadline:`${year}-07-27`,nextDraftDate:`${year+1}-07-11`,ineligibleFrom:null})});
  result.academics[a.playerId]=structuredClone(academic);
 }
 return result;
}
/** Returned records must remain traceable to the actual earlier draft, rather
 * than accepting an arbitrary newly supplied identity as a historical player. */
export function validateUSReturningDraftHistory(calendar:USRecruitmentCalendar,year:number):void {
 const current=calendar.years[year]!,e=current.evidence;if(!e?.returning)return;
 for(const a of e.returning.assessments.filter(a=>a.status==='eligible')){
  const prior=calendar.years[a.lastDraftYear],p=prior?.draft?.prospects[a.playerId],next=current.draft?.prospects[a.playerId];
  if(!p||!next||JSON.stringify(p.player)!==JSON.stringify(next.player)||JSON.stringify(p.identity)!==JSON.stringify(next.identity)||JSON.stringify(prior!.evidence?.academics[a.playerId])!==JSON.stringify(e.academics[a.playerId]))throw new USRuleError('draftState');
  const selecting=[...new Set(Object.values(calendar.years).filter(y=>y.year<year).flatMap(y=>{const t=y.draft?.talks[a.playerId],slot=t?y.draft!.slots.find(s=>s.id===t.slotId):undefined;return slot?[slot.clubId]:[]}))];
  if(JSON.stringify(selecting)!==JSON.stringify(next.priorSelectingClubs))throw new USRuleError('draftState');
 }
}
