/** Accepted R95/Q1 synthetic eligibility. Birthplace is evidence for a distribution only,
 * never a legal eligibility decision. No school, citizenship or hometown is generated.
 */
import {rng} from '../../draftroom';
import {ageOn} from '../../model/player';
import type {Player} from '../../model/types';
import type {USIdentity} from './identity';
import {validISODate} from './calendar';
import {USRuleError} from './types';

export type USResidency='draftRegion'|'internationalRegion';
export type USAcademicQualification='highSchoolNoFourYearCollege'|'juniorCollegeOneYear'|'fourYearJuniorCompleted'|'fourYearEnrolled'|'unknown';
export interface USEntryEligibility {
 version:1;basis:'fictional-R95-Q1';residency:USResidency;
 academic:USAcademicQualification;assessedOn:string;
}
const draftBirthRegions=new Set(['US','CA','PR']);
const knownPathways=new Set(['high-school','college-two-year','college-graduate','college-early','overseas-return','overseas','independent','study-abroad']);

/** Separate, versioned stream: reading another locale or redrawing abilities cannot change residency. */
export function generateUSResidency(seed:string,id:string,birthCountry:string):USResidency {
 if(!seed||!id||!birthCountry)throw new USRuleError('contract');
 const probability=draftBirthRegions.has(birthCountry)?0.95:0.05;
 return rng(`${seed}|us-residency-r95-v1|${id}`)()<probability?'draftRegion':'internationalRegion';
}

/** Q1 uses only the original pathway tag, before the N1 adapter clears Korean biography.
 * Unknown future tags fail explicitly; they never silently become high-school qualifications.
 */
export function q1AcademicQualification(pathway:string,age:number):USAcademicQualification {
 if(!Number.isSafeInteger(age)||age<0||!knownPathways.has(pathway))throw new USRuleError('contract');
 if(pathway==='college-two-year')return 'juniorCollegeOneYear';
 if(pathway==='college-graduate')return 'fourYearJuniorCompleted';
 if(pathway==='college-early')return age>=21?'fourYearEnrolled':'juniorCollegeOneYear';
 return 'highSchoolNoFourYearCollege';
}

export function createUSEntryEligibility(seed:string,player:Player,identity:USIdentity,assessmentDate:string):USEntryEligibility {
 if(!validISODate(player.birthday)||!validISODate(assessmentDate)||player.birthday>=assessmentDate)throw new USRuleError('contract');
 const residency=generateUSResidency(seed,player.id,identity.birthCountry);
 return {version:1,basis:'fictional-R95-Q1',residency,academic:residency==='draftRegion'?q1AcademicQualification(player.origin.entryCategory??'',ageOn(player.birthday,assessmentDate)):'unknown',assessedOn:assessmentDate};
}

/** Residency/education/age checks only. Being draft-eligible is not a selection or a signed contract;
 * international registration and the contract window remain separate transaction requirements.
 */
export function entryQualificationsMet(record:USEntryEligibility,birthday:string):boolean {
 if(record.version!==1||record.basis!=='fictional-R95-Q1'||!validISODate(record.assessedOn)||!validISODate(birthday)||birthday>=record.assessedOn)return false;
 const age=ageOn(birthday,record.assessedOn);
 if(record.residency==='internationalRegion')return record.academic==='unknown'&&ageOn(birthday,`${record.assessedOn.slice(0,4)}-08-31`)>=17;
 if(record.residency!=='draftRegion')return false;
 return ['highSchoolNoFourYearCollege','juniorCollegeOneYear','fourYearJuniorCompleted'].includes(record.academic)||record.academic==='fourYearEnrolled'&&age>=21;
}
