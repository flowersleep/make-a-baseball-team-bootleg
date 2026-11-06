/** Retain DG1/Q-rem evidence without storing another complete copy of every
 * candidate already present in the draft and international sessions. */
import type {USProspectSupply,USUnsignedProspect} from './prospect-supply';
import {checkUSProspectSupply} from './prospect-supply';
import type {USAcademicRecord} from './academic-records';
import {validateUSAcademicRecord} from './academic-records';
import type {USAmateurDraftOrder} from './draft-order';
import type {USRecruitmentYear} from './recruitment-calendar';
import {USRuleError} from './types';
import type {USReturningDraftAssessment} from './returning-draft-candidates';
import {entryQualificationsMet} from './entry-eligibility';
export interface USRecruitmentEvidence {
 version:1;policy:'DG1+DB1+Q-rem';
 order:USAmateurDraftOrder;
 supply:Omit<USProspectSupply,'prospects'|'unavailable'>&{unavailable:Record<string,USUnsignedProspect>;retained?:Record<string,USUnsignedProspect>;domesticMetadata:Record<string,Pick<USUnsignedProspect,'sourcePathway'|'medical'>>};
 academics:Record<string,USAcademicRecord>;
 returning?:{policy:'N-new';assessments:USReturningDraftAssessment[]};
}
export function createUSRecruitmentEvidence(supply:USProspectSupply,academics:Record<string,USAcademicRecord>,order:USAmateurDraftOrder):USRecruitmentEvidence {
 if(!checkUSProspectSupply(supply)||order.year!==supply.year||order.slots.length!==supply.draftSelectionCount)throw new USRuleError('draftState');
 const {prospects,unavailable,...metadata}=supply;
 return {version:1,policy:'DG1+DB1+Q-rem',order:structuredClone(order),supply:{...structuredClone(metadata),unavailable:Object.fromEntries(unavailable.map(id=>[id,structuredClone(prospects[id]!)])),...(supply.held?{retained:Object.fromEntries(supply.held.map(id=>[id,structuredClone(prospects[id]!)]))}:{}),domesticMetadata:Object.fromEntries(supply.domestic.map(id=>[id,{sourcePathway:prospects[id]!.sourcePathway,medical:structuredClone(prospects[id]!.medical)}]))},academics:structuredClone(academics)};
}
export function validateUSRecruitmentEvidence(y:USRecruitmentYear):void {
 const e=y.evidence;if(!e)return;
 if(e.version!==1||e.policy!=='DG1+DB1+Q-rem'||!y.draft||!y.international||e.order.year!==y.year||e.supply.year!==y.year||e.supply.policy!=='DG1'||JSON.stringify(e.order.slots)!==JSON.stringify(y.draft.slots))throw new USRuleError('draftState');
 const prospects:Record<string,USUnsignedProspect>={...e.supply.unavailable,...e.supply.retained};
 for(const id of e.supply.domestic){
  const p=y.draft.prospects[id],meta=e.supply.domesticMetadata[id],academic=e.academics[id];
  if(!p||!meta||!academic)throw new USRuleError('draftState');validateUSAcademicRecord(academic);
  if(academic.playerId!==id||academic.createdYear!==y.year)throw new USRuleError('draftState');
  if(academic.enrollment&&(!y.academicProcessedOn||y.draft.talks[id]?.status==='signed'))throw new USRuleError('contract');
  prospects[id]={player:p.player,identity:p.identity,eligibility:p.eligibility,negotiationIntent:p.negotiationIntent??null,...meta};
 }
 for(const id of e.supply.international){const p=y.international.prospects[id];if(!p)throw new USRuleError('contract');prospects[id]=p;}
 const returned=e.returning?.assessments.filter(a=>a.status==='eligible')??[],returnedIds=returned.map(a=>a.playerId);
 if(e.returning){
  if(e.returning.policy!=='N-new'||!Array.isArray(e.returning.assessments)||new Set(e.returning.assessments.map(a=>a.playerId)).size!==e.returning.assessments.length)throw new USRuleError('draftState');
  for(const a of returned){
   const p=y.draft.prospects[a.playerId],r=e.academics[a.playerId];
   if(!p||!r||e.supply.domestic.includes(a.playerId)||a.firstDraftYear>a.lastDraftYear||a.lastDraftYear>=y.year||a.assessedFor!==y.draftDates[0]||!a.eligibility||JSON.stringify(a.eligibility)!==JSON.stringify(p.eligibility)||!entryQualificationsMet(p.eligibility,p.player.birthday)||r.playerId!==a.playerId||r.createdYear!==a.firstDraftYear)throw new USRuleError('draftState');
   validateUSAcademicRecord(r);
  }
 }
 const supply:USProspectSupply={...e.supply,prospects,unavailable:Object.keys(e.supply.unavailable)};
 if(!checkUSProspectSupply(supply)||Object.keys(e.academics).length!==e.supply.domestic.length+returnedIds.length||Object.keys(y.draft.prospects).length!==e.supply.domestic.length+returnedIds.length||e.supply.scope!=='domestic'&&Object.keys(y.international.prospects).length!==e.supply.international.length||e.supply.scope==='domestic'&&!y.internationalEvidence)throw new USRuleError('draftState');
}
