/** Q-rem, explicitly adopted 2026-10-29. Fictional eligibility records only;
 * no real school, transcript, birthplace change or ability modifier is generated. */
import type {USUnsignedProspect} from './prospect-supply';
import type {USEntryEligibility} from './entry-eligibility';
import {entryQualificationsMet} from './entry-eligibility';
import {validISODate} from './calendar';
import {USRuleError} from './types';
export interface USAcademicRecord {
 version:1;basis:'fictional-Q-rem';playerId:string;createdYear:number;initialYearsRemaining:0|1|2|4;
 initialQualification:USEntryEligibility['academic'];
 /** The source college-intent flag is retained independently of N1's public biography. */
 intendsCollege:boolean;enrollment:null|{date:string;basis:'Q-rem-Sept1'};
}
export function createUSAcademicRecord(p:USUnsignedProspect,year:number):USAcademicRecord {
 if(!Number.isSafeInteger(year)||p.eligibility.residency!=='draftRegion'||!entryQualificationsMet(p.eligibility,p.player.birthday))throw new USRuleError('contract');
 const initialYearsRemaining=p.sourcePathway==='college-graduate'?0:p.sourcePathway==='college-early'?1:p.eligibility.academic==='juniorCollegeOneYear'?2:4;
 return {version:1,basis:'fictional-Q-rem',playerId:p.player.id,createdYear:year,initialYearsRemaining,initialQualification:p.eligibility.academic,intendsCollege:p.negotiationIntent==='college',enrollment:null};
}
export function validateUSAcademicRecord(r:USAcademicRecord):void {
 if(!r||r.version!==1||r.basis!=='fictional-Q-rem'||!r.playerId||!Number.isSafeInteger(r.createdYear)||![0,1,2,4].includes(r.initialYearsRemaining)||!['highSchoolNoFourYearCollege','juniorCollegeOneYear','fourYearJuniorCompleted','fourYearEnrolled'].includes(r.initialQualification)||typeof r.intendsCollege!=='boolean'||r.enrollment&&(!r.intendsCollege||!r.initialYearsRemaining||r.enrollment.basis!=='Q-rem-Sept1'||r.enrollment.date!==`${r.createdYear}-09-01`))throw new USRuleError('contract');
}
/** The caller supplies actual unsigned status. Signing precludes a school-return event. */
export function enrollUSUnsignedProspect(record:USAcademicRecord,date:string,unsigned:boolean):USAcademicRecord {
 validateUSAcademicRecord(record);
 if(!validISODate(date)||date<`${record.createdYear}-09-01`||typeof unsigned!=='boolean')throw new USRuleError('calendar');
 if(record.enrollment||!unsigned||!record.intendsCollege||record.initialYearsRemaining===0)return structuredClone(record);
 return {...record,enrollment:{date:`${record.createdYear}-09-01`,basis:'Q-rem-Sept1'}};
}
/** Annual draft eligibility assessment; completed school years are an explicit
 * game assumption from the approved Q-rem record, not professional service. */
export function assessUSAcademicDraft(record:USAcademicRecord,prior:USEntryEligibility,birthday:string,draftDate:string):{eligibility:USEntryEligibility;yearsRemaining:number;eligible:boolean} {
 validateUSAcademicRecord(record);
 if(!validISODate(draftDate)||draftDate<prior.assessedOn||prior.residency!=='draftRegion')throw new USRuleError('calendar');
 const completed=record.enrollment&&draftDate>=record.enrollment.date?Math.max(0,Number(draftDate.slice(0,4))-record.createdYear):0;
 const yearsRemaining=Math.max(0,record.initialYearsRemaining-completed);
 let academic=record.initialQualification;
 if(record.enrollment){
  if(yearsRemaining===0)academic='fourYearJuniorCompleted';
  else if(record.initialQualification==='juniorCollegeOneYear')academic='juniorCollegeOneYear';
  else academic=completed>=3?'fourYearJuniorCompleted':'fourYearEnrolled';
 }
 const eligibility:USEntryEligibility={...prior,academic,assessedOn:draftDate};
 return {eligibility,yearsRemaining,eligible:entryQualificationsMet(eligibility,birthday)};
}
