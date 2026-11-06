/** Approved DG1 / DB1 / Q-rem adapters. League ordering and cash/ownership
 * remain separate inputs: generating a candidate is never a signing. */
import {futureValue,currentValue} from '../../league/players';
import {generateUSProspectSupply,checkUSProspectSupply,type USProspectSupply} from './prospect-supply';
import {createUSAcademicRecord,type USAcademicRecord} from './academic-records';
import {usAmateurLastSigningDate} from './amateur-deadlines';
import {usAmateurSlotUSD} from './amateur-slots';
import {createUSAmateurDraft,type USAmateurProspect} from './draft-session';
import {createUSInternationalSession,type USInternationalProspect} from './international-session';
import type {USAmateurDraftOrder} from './draft-order';
import type {USInternationalPool} from './amateur-rules';
import type {USRecruitmentYear} from './recruitment-calendar';
import {USRuleError} from './types';
import {createUSRecruitmentEvidence} from './recruitment-evidence';
import {createUSInternationalNegotiationCalendar} from './international-calendar';

export function prepareUSRecruitmentProspects(s:USProspectSupply):{domestic:USAmateurProspect[];international:USInternationalProspect[];academics:Record<string,USAcademicRecord>;demandPolicy:'DB1'} {
 if(!checkUSProspectSupply(s))throw new USRuleError('draftState');
 const academics:Record<string,USAcademicRecord>={},ordinaryDeadline=`${s.year}-07-27`,nextDraftDate=`${s.year+1}-07-11`;
 const domestic=s.domestic.map(id=>{
  const p=s.prospects[id]!,academic=createUSAcademicRecord(p,s.year);academics[id]=academic;
  return {player:structuredClone(p.player),identity:structuredClone(p.identity),eligibility:structuredClone(p.eligibility),askUSD:'assignedSlot' as const,lateRoundAskUSD:150000,negotiationIntent:p.negotiationIntent,signingDeadline:usAmateurLastSigningDate({selected:true,collegeEligibilityExhausted:academic.initialYearsRemaining===0,ordinaryDeadline,nextDraftDate,ineligibleFrom:null}),unsignedCompensationEligible:p.medical.status==='normal'};
 });
 // Identical public ranking to the existing amateur selector; IDs resolve tied
 // valuations deterministically without consulting hidden abilities or rerolling.
 const ranked=[...s.international].sort((a,b)=>futureValue(s.prospects[b]!.player)-futureValue(s.prospects[a]!.player)||currentValue(s.prospects[b]!.player)-currentValue(s.prospects[a]!.player)||a.localeCompare(b,'en'));
 const international=ranked.map((id,index)=>({...structuredClone(s.prospects[id]!),askUSD:Math.max(10000,Math.min(3000000,usAmateurSlotUSD(index+1,1)))}));
 return {domestic,international,academics,demandPolicy:'DB1'};
}
/** Call after actual draft-order consequences and international allocations have
 * been resolved. No PPI ranking, new-club CB order, money or club start date is inferred. */
export function createUSRecruitmentYear(input:{seed:string;order:USAmateurDraftOrder;internationalOpenedOn:string;activeFrom:Record<string,string>;pools:Record<string,USInternationalPool>}):{year:USRecruitmentYear;supply:USProspectSupply;academics:Record<string,USAcademicRecord>;demandPolicy:'DB1'} {
 const {order}=input,year=order.year,clubs=Object.keys(input.activeFrom).sort();
 if(![30,32].includes(clubs.length)||!order.slots.length||order.slots.some(s=>!clubs.includes(s.clubId)))throw new USRuleError('draftState');
 const supply=generateUSProspectSupply(input.seed,year,clubs.length,order.slots.length),prepared=prepareUSRecruitmentProspects(supply);
 const draft=createUSAmateurDraft({seed:input.seed,year,clubs,slots:order.slots,prospects:prepared.domestic,openedOn:`${year}-07-11`,ordinaryDeadline:`${year}-07-27`,negotiationUnitUSD:1});
 const international=createUSInternationalSession({seed:input.seed,year,openedOn:input.internationalOpenedOn,negotiationUnitUSD:1,activeFrom:input.activeFrom,pools:input.pools,prospects:prepared.international});
 return {year:{year,draftDates:[`${year}-07-11`,`${year}-07-12`],internationalWindow:{opens:`${year}-01-15`,closes:`${year}-12-15`},draft,poolAccounting:{},international,internationalNegotiations:createUSInternationalNegotiationCalendar(year,input.internationalOpenedOn),acknowledged:[],evidence:createUSRecruitmentEvidence(supply,prepared.academics,order)},supply,academics:prepared.academics,demandPolicy:'DB1'};
}
