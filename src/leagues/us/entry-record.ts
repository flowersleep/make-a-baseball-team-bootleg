/** Accepted S15 historical first-signing template. Actual interactive signing actions
 * supply their own date; they never use this template implicitly.
 */
import type {Player} from '../../model/types';
import {ageOn} from '../../model/player';
import {applyUSIdentity,createUSIdentity,type USIdentity} from './identity';
import {createUSEntryEligibility,entryQualificationsMet,generateUSResidency,type USEntryEligibility} from './entry-eligibility';
import {firstMinorContractTerm} from './minor-contracts';
import {validISODate} from './calendar';
import {USRuleError} from './types';

export interface USFirstEntryRecord {
 eligibility:USEntryEligibility;
 firstSignedOn:string;firstProfessionalYear:number;signedAge:number;
 firstMinorTerm:6|7;
 dateBasis:'historical-S15'|'recorded-action';
}

export function historicalFirstSigningDate(seed:string,id:string,birthCountry:string,year:number):string {
 if(!Number.isSafeInteger(year)||year<1||year>9999)throw new USRuleError('contract');
 return `${String(year).padStart(4,'0')}-${generateUSResidency(seed,id,birthCountry)==='draftRegion'?'07-15':'01-15'}`;
}

/** Minimal fictional entry facts, prepared before ownership and USD contract issuance.
 * This does not pick a club, award a draft selection or invent a signing bonus.
 */
export function prepareUSFirstEntry(seed:string,source:Player,identity:USIdentity,date:string,dateBasis:USFirstEntryRecord['dateBasis'],savedEligibility?:USEntryEligibility):{player:Player;entry:USFirstEntryRecord} {
 if(!validISODate(date)||!['historical-S15','recorded-action'].includes(dateBasis)||!['amateur','freeAgent'].includes(source.status)||source.contract||source.career.length)throw new USRuleError('contract');
 const year=Number(date.slice(0,4));
 if(dateBasis==='historical-S15'&&date!==historicalFirstSigningDate(seed,source.id,identity.birthCountry,year))throw new USRuleError('contract');
 // N1 clears Korean biography after Q1 is recorded. Reuse that explicit saved
 // qualification instead of rebuilding an empty pathway as an invented school.
 if(savedEligibility&&(!entryQualificationsMet(savedEligibility,source.birthday)||savedEligibility.assessedOn>date||savedEligibility.residency!==generateUSResidency(seed,source.id,identity.birthCountry)))throw new USRuleError('contract');
 const eligibility=savedEligibility?{...savedEligibility,assessedOn:date}:createUSEntryEligibility(seed,source,identity,date);
 if(!entryQualificationsMet(eligibility,source.birthday))throw new USRuleError('contract');
 if(eligibility.residency==='internationalRegion'&&(date.slice(5)<'01-15'||date.slice(5)>'12-15'))throw new USRuleError('contract');
 const player=structuredClone(source);applyUSIdentity(player,identity);player.proSince=year;
 const entry:USFirstEntryRecord={eligibility,firstSignedOn:date,firstProfessionalYear:year,signedAge:ageOn(player.birthday,date),firstMinorTerm:firstMinorContractTerm(player.birthday,date),dateBasis};
 return {player,entry};
}

export function prepareHistoricalUSEntrant(seed:string,source:Player,year:number){
 if(source.origin.kind!=='draftClass'||source.origin.draftYear!==year)throw new USRuleError('contract');
 const identity=createUSIdentity(seed,source.id),date=historicalFirstSigningDate(seed,source.id,identity.birthCountry,year);
 return {...prepareUSFirstEntry(seed,source,identity,date,'historical-S15'),identity};
}

/** Shared guard for future game, registration and pay callers. Keep unsigned prospects out
 * of professional records instead of crediting a whole first season before their signing date.
 */
export function professionalActivityAllowed(entry:USFirstEntryRecord,date:string):boolean {
 return validISODate(date)&&validISODate(entry.firstSignedOn)&&entry.eligibility.assessedOn===entry.firstSignedOn&&entry.firstProfessionalYear===Number(entry.firstSignedOn.slice(0,4))&&date>=entry.firstSignedOn;
}
