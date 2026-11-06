/** MLR1/5 with adopted R5-D/E. Rule5 meetings are not option professional
 * seasons or Major service years. Unknown first-season evidence stays unknown. */
import {addCalendarDays,validISODate} from './calendar';
import {USRuleError} from './types';
export const US_RULE5_PRICES={major:100000,minor:24000,return:50000} as const;
export function usRule5Date(year:number):string {
 const first=`${year}-12-01`;if(!Number.isSafeInteger(year)||!validISODate(first))throw new USRuleError('calendar');
 return addCalendarDays(first,(3-new Date(first+'T12:00:00Z').getUTCDay()+7)%7+7);
}
export interface USRule5EligibilityFacts {
 birthday:string;firstSignedOn:string;meeting:string;
 /** Later of the first assigned club's championship finish and ALL Minor
  * season/postseason finishes. Not the player's last appearance date. */
 firstSeasonEndedOn?:string;
 previouslyEligible:boolean;outrighted:boolean;sameClubResignedWithinYear:boolean;
 voluntarilyExposed:boolean;
}
export function usRule5Eligibility(f:USRule5EligibilityFacts):{eligible:boolean|'unknown';reason:'previouslyEligible'|'outright'|'resigned'|'voluntary'|'meetings'|'firstSeasonEvidence';ageOnJune5:number;requiredMeetings:4|5;earliestEligibleYear:number;latestEligibleYear:number} {
 if(!f||![f.birthday,f.firstSignedOn,f.meeting].every(validISODate)||f.birthday>=f.firstSignedOn||f.firstSignedOn>f.meeting||f.meeting!==usRule5Date(Number(f.meeting.slice(0,4)))||[f.previouslyEligible,f.outrighted,f.sameClubResignedWithinYear,f.voluntarilyExposed].some(v=>typeof v!=='boolean'))throw new USRuleError('contract');
 const signedYear=Number(f.firstSignedOn.slice(0,4)),cutoffYear=signedYear-Number(f.firstSignedOn<`${signedYear}-06-05`),cutoff=`${cutoffYear}-06-05`;
 const ageOnJune5=cutoffYear-Number(f.birthday.slice(0,4))-Number(f.birthday.slice(5)>cutoff.slice(5));
 if(ageOnJune5<0)throw new USRuleError('contract');
 const requiredMeetings:4|5=ageOnJune5<=18?5:4,firstMeetingYear=signedYear+Number(f.firstSignedOn>=usRule5Date(signedYear));
 let earliestEligibleYear=firstMeetingYear+requiredMeetings-1,latestEligibleYear=earliestEligibleYear;
 if(f.firstSeasonEndedOn!==undefined){
  if(!validISODate(f.firstSeasonEndedOn)||f.firstSeasonEndedOn.slice(0,4)!==f.firstSignedOn.slice(0,4))throw new USRuleError('calendar');
  if(f.firstSignedOn>f.firstSeasonEndedOn&&f.firstSignedOn<usRule5Date(signedYear))earliestEligibleYear=++latestEligibleYear;
 }else if(firstMeetingYear===signedYear)latestEligibleYear++;
 const evidence={ageOnJune5,requiredMeetings,earliestEligibleYear,latestEligibleYear};
 if(f.previouslyEligible)return {...evidence,eligible:true,reason:'previouslyEligible'};
 if(f.outrighted)return {...evidence,eligible:true,reason:'outright'};
 if(f.sameClubResignedWithinYear)return {...evidence,eligible:true,reason:'resigned'};
 if(f.voluntarilyExposed)return {...evidence,eligible:true,reason:'voluntary'};
 const year=Number(f.meeting.slice(0,4));
 return {...evidence,eligible:year>=latestEligibleYear?true:year<earliestEligibleYear?false:'unknown',reason:year>=earliestEligibleYear&&year<latestEligibleYear?'firstSeasonEvidence':'meetings'};
}
export interface USRule5Protection {major:string[];minor:string[]}
export function validateUSRule5Protection(p:USRule5Protection,owned:readonly string[]):void {
 if(!p||!Array.isArray(p.major)||!Array.isArray(p.minor)||p.major.length>40||p.minor.length>38||new Set([...p.major,...p.minor]).size!==p.major.length+p.minor.length||[...p.major,...p.minor].some(id=>!owned.includes(id)))throw new USRuleError('roster');
}
export function usRule5Participants(clubs:readonly string[],expansion:[string,string],foundingYear:number,entry:'immediate'|'afterMinors',meetingYear:number):string[]{
 if(new Set(clubs).size!==clubs.length||new Set(expansion).size!==2||expansion.some(id=>!clubs.includes(id))||![foundingYear,meetingYear].every(Number.isSafeInteger)||meetingYear<foundingYear||!['immediate','afterMinors'].includes(entry))throw new USRuleError('clubs');
 const firstMajor=foundingYear+(entry==='immediate'?1:2);
 return clubs.filter(id=>!expansion.includes(id)||meetingYear>=firstMajor-1);
}
/** A picked player stays restricted through the entire next season even if
 * 90 active days arrive earlier. Later seasons release the hold at aggregate90. */
export function usRule5ActiveRestriction(input:{selectedOn:string;date:string;firstMajorSeasonClosing:string;activeDays:Record<number,number>}):boolean {
 const {selectedOn,date,firstMajorSeasonClosing,activeDays}=input,firstYear=Number(selectedOn.slice(0,4))+1;
 if(![selectedOn,date,firstMajorSeasonClosing].every(validISODate)||date<selectedOn||Number(firstMajorSeasonClosing.slice(0,4))!==firstYear||Object.entries(activeDays).some(([y,n])=>!/^\d{4}$/.test(y)||Number(y)<firstYear||Number(y)>Number(date.slice(0,4))||!Number.isSafeInteger(n)||n<0||n>366))throw new USRuleError('calendar');
 return date<=firstMajorSeasonClosing||Object.values(activeDays).reduce((sum,n)=>sum+n,0)<90;
}
