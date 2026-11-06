/** Initial offers use accepted C1 prices and T1 age lengths. Signing dates, negotiated clauses and
 * prior arbitration participation are facts supplied by the historical initializer, not guessed here. */
import {ageIn} from '../../league/players';
import type {Player} from '../../model/types';
import type {USProfessionalRecord} from './personnel';
import {serviceTotal,missingServiceSeasons} from './service-history';
import {negotiationBase} from './economy';
import {USRuleError} from './types';

/** Same age boundaries as source freeAgentContract, without its KRW/WAR price calculation. */
export function initialVeteranYears(age:number):1|2|3|4 {
 if(!Number.isSafeInteger(age)||age<0)throw new USRuleError('contract');
 return age<=31?4:age<=33?3:age<=35?2:1;
}
export interface InitialArbitration {yearIndex:number;superTwo:boolean}
export function initialMajorOffer(player:Player,career:USProfessionalRecord,year:number,arbitration:InitialArbitration|null){
 if(!Number.isSafeInteger(year)||year<player.proSince||career.service.some(s=>s.year>=year)||missingServiceSeasons(career.service,player.proSince,year).length)throw new USRuleError('contract');
 const service=serviceTotal(career.service),kind=service.total>=6*172?'freeAgent':service.total>=3*172||arbitration?'arbitration':'preArbitration';
 if(kind==='arbitration'&&(!arbitration||service.total<2*172||typeof arbitration.superTwo!=='boolean'||service.total<3*172&&!arbitration.superTwo)||kind!=='arbitration'&&arbitration)throw new USRuleError('contract');
 const annual=negotiationBase(player.scouting.current,kind,arbitration?.yearIndex??0,arbitration?.superTwo??false);
 const years=kind==='freeAgent'?initialVeteranYears(ageIn(player,year)):1;
 return {kind,estimatedService:service.estimated,years,salaries:Array.from({length:years},(_,i)=>({year:year+i,majorUSD:annual})),basis:'C1+T1' as const};
}
