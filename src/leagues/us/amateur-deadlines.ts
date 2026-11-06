/** MLR4(d),(f),(h),(i): calendar facts only; academic status is supplied explicitly. */
import {validISODate} from './calendar';
import {USRuleError} from './types';
function addDays(date:string,days:number):string {
 if(!validISODate(date))throw new USRuleError('calendar');
 return new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10);
}
export function usAmateurClosedPeriodStarts(nextDraftDate:string):string {return addDays(nextDraftDate,-7)}
export interface USAmateurDeadlineFacts {
 selected:boolean;collegeEligibilityExhausted:boolean;ordinaryDeadline:string;nextDraftDate:string;
 /** First date signing is prohibited by actual enrollment or another documented eligibility change. */
 ineligibleFrom:string|null;
}
/** Date-only games may sign on the returned day. The next closed period starts
 * at00:01 ET, so it is not itself a signable calendar date. */
export function usAmateurLastSigningDate(facts:USAmateurDeadlineFacts):string {
 if(typeof facts.selected!=='boolean'||typeof facts.collegeEligibilityExhausted!=='boolean'||!validISODate(facts.ordinaryDeadline)||!validISODate(facts.nextDraftDate)||facts.ordinaryDeadline>=facts.nextDraftDate||facts.ineligibleFrom!==null&&!validISODate(facts.ineligibleFrom))throw new USRuleError('calendar');
 let result=facts.selected&&!facts.collegeEligibilityExhausted?facts.ordinaryDeadline:addDays(facts.nextDraftDate,-8);
 if(facts.ineligibleFrom){const before=addDays(facts.ineligibleFrom,-1);if(before<result)result=before}
 return result;
}
/** Not every unsigned player is a draft-and-follow candidate. Facts must be
 * recorded separately; no school attendance or election is generated here. */
export function usDraftAndFollowWindow(facts:{round:number;unsignedAtOrdinaryDeadline:boolean;attendedFallAndSpringJuniorCollege:boolean;seasonEndedOn:string;nextDraftDate:string}):{from:string;through:string}|null {
 if(!Number.isInteger(facts.round)||facts.round<1||facts.round>20||typeof facts.unsignedAtOrdinaryDeadline!=='boolean'||typeof facts.attendedFallAndSpringJuniorCollege!=='boolean'||!validISODate(facts.seasonEndedOn)||!validISODate(facts.nextDraftDate))throw new USRuleError('calendar');
 if(facts.round<=10||!facts.unsignedAtOrdinaryDeadline||!facts.attendedFallAndSpringJuniorCollege)return null;
 const from=addDays(facts.seasonEndedOn,1),through=addDays(facts.nextDraftDate,-8);
 return from<=through?{from,through}:null;
}
export function mayReselectUSUnsignedProspect(priorSelectingClubs:readonly string[],clubId:string,consentedClubs:readonly string[]):boolean {
 if(!clubId||[...priorSelectingClubs,...consentedClubs].some(id=>!id))throw new USRuleError('draftState');
 return !priorSelectingClubs.includes(clubId)||consentedClubs.includes(clubId);
}
