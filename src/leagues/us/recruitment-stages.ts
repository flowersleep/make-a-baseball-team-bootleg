/** January international recruitment and July amateur order have separate
 * immutable candidate streams. Existing offers and signatures never reroll. */
import {generateUSProspectSupply,checkUSProspectSupply,type USProspectSupply,type USUnsignedProspect} from './prospect-supply';
import {prepareUSRecruitmentProspects} from './recruitment-factory';
import {createUSInternationalSession} from './international-session';
import {createUSInternationalNegotiationCalendar} from './international-calendar';
import {createUSAmateurDraft} from './draft-session';
import {createUSRecruitmentEvidence} from './recruitment-evidence';
import type {USRecruitmentYear} from './recruitment-calendar';
import type {USAmateurDraftOrder} from './draft-order';
import type {USInternationalPool} from './amateur-rules';
import {USRuleError} from './types';
import type {USReturningDraftSupply} from './returning-draft-supply';
export interface USInternationalRecruitmentEvidence {
 version:1;supply:Omit<USProspectSupply,'prospects'>;retained:Record<string,USUnsignedProspect>;
}
export function createUSInternationalRecruitmentYear(input:{seed:string;year:number;activeFrom:Record<string,string>;pools:Record<string,USInternationalPool>}):USRecruitmentYear {
 const {seed,year}=input,clubs=Object.keys(input.activeFrom),supply=generateUSProspectSupply(seed,year,clubs.length,0,'international'),prepared=prepareUSRecruitmentProspects(supply);
 const openedOn=`${year}-01-15`,international=createUSInternationalSession({seed,year,openedOn,negotiationUnitUSD:1,activeFrom:input.activeFrom,pools:input.pools,prospects:prepared.international});
 const {prospects,...metadata}=supply;
 return {year,draftDates:[`${year}-07-11`,`${year}-07-12`],internationalWindow:{opens:openedOn,closes:`${year}-12-15`},international,internationalNegotiations:createUSInternationalNegotiationCalendar(year,openedOn),acknowledged:[],internationalEvidence:{version:1,supply:metadata,retained:Object.fromEntries([...(supply.held??[]),...supply.unavailable].map(id=>[id,prospects[id]!]))}};
}
export function openUSAmateurRecruitmentDraft(source:USRecruitmentYear,seed:string,order:USAmateurDraftOrder,returning?:USReturningDraftSupply):USRecruitmentYear {
 if(source.draft||source.evidence||!source.international||!source.internationalEvidence||order.year!==source.year)throw new USRuleError('draftState');
 const clubs=Object.keys(source.international.pools),supply=generateUSProspectSupply(seed,source.year,clubs.length,order.slots.length,'domestic'),prepared=prepareUSRecruitmentProspects(supply);
 const draft=createUSAmateurDraft({seed,year:source.year,clubs,slots:order.slots,prospects:[...prepared.domestic,...(returning?.prospects??[])],openedOn:source.draftDates[0],ordinaryDeadline:`${source.year}-07-27`,negotiationUnitUSD:1});
 const evidence=createUSRecruitmentEvidence(supply,prepared.academics,order);
 if(returning){evidence.returning={policy:returning.policy,assessments:structuredClone(returning.assessments)};Object.assign(evidence.academics,structuredClone(returning.academics));}
 return {...source,draft,poolAccounting:{},evidence};
}
export function validateUSInternationalRecruitmentEvidence(y:USRecruitmentYear):void {
 const e=y.internationalEvidence;if(!e)return;
 if(e.version!==1||e.supply.scope!=='international'||e.supply.year!==y.year||!y.international||e.supply.international.length!==Object.keys(y.international.prospects).length)throw new USRuleError('contract');
 const supply={...e.supply,prospects:{...e.retained,...y.international.prospects}};
 if(!checkUSProspectSupply(supply))throw new USRuleError('contract');
}
