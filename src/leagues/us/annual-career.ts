/** Annual US registration accounting. No growth, contract decision or KBO service conversion. */
import {addCalendarDays, validISODate} from './calendar';
import {creditMinorContractSeason} from './minor-contracts';
import {validatePersonnel, type USPersonnel} from './personnel';
import {fullProfessionalSeason} from './roster';
import {playerYearService, type USRegistrationLedger} from './service-ledger';
import {USRuleError} from './types';

export interface USCareerYearFacts {
  /** An actual appearance, not registration or estimated bootstrap service. */
  majorAppearance:boolean;
  professionalActiveDays:number;
  professionalInjuredDays:number;
  minorActiveDays:number;
  minorInjuredDays:number;
  minorDevelopmentDays:number;
  restrictedForRefusalDays:number;
  entireSeasonMajorList:boolean;
}
export interface USCareerYearRecord extends USCareerYearFacts {
  year:number;
  majorServiceDays:number;
  majorListDays:number;
  /** Actual active days excluding IL/DFA; separate from capped service and list days.
   * Optional only for legacy records, which cannot establish rookie eligibility. */
  majorActiveDays?:number;
  optionedDays:number;
  optionYearUsed:boolean;
  fullProfessionalSeason:boolean;
  minorContractSeason:boolean;
}
export type USCareerYearRecords=Record<string,USCareerYearRecord>;
const integer=(n:number)=>Number.isSafeInteger(n)&&n>=0;
/** X1 approved: a recorded playing/list-activity year counts once, including short seasons.
 * Contract-only pay, bootstrap service estimates and zero-activity reserve training do not. */
export function hasUSProfessionalExperience(f:USCareerYearFacts):boolean {
  if(typeof f.majorAppearance!=='boolean'||[f.professionalActiveDays,f.professionalInjuredDays,f.minorActiveDays,f.minorInjuredDays,f.minorDevelopmentDays].some(n=>!integer(n)||n>366))throw new USRuleError('contract');
  return f.majorAppearance||f.professionalActiveDays+f.professionalInjuredDays+f.minorActiveDays+f.minorInjuredDays+f.minorDevelopmentDays>0;
}
/** Rebuild legacy saves only from actual year-close evidence, never elapsed contract years. */
export function restoreUSProfessionalExperienceSeasons(personnel:USPersonnel,annualRecords:readonly USCareerYearRecords[]):USPersonnel {
  validatePersonnel(personnel);const next=structuredClone(personnel),years:Record<string,Set<number>>={};
  for(const id of Object.keys(next.careers))years[id]=new Set();
  for(const records of annualRecords)for(const [id,record] of Object.entries(records)){
    if(!next.careers[id]||!Number.isSafeInteger(record.year)||record.year<next.players[id]!.proSince)throw new USRuleError('contract');
    if(hasUSProfessionalExperience(record))years[id]!.add(record.year);
  }
  for(const [id,record] of Object.entries(next.careers))record.professionalExperienceSeasons=[...years[id]!].sort((a,b)=>a-b);
  validatePersonnel(next);return next;
}

/** Validate intervals before trusting aggregate service. Later entrants may begin midseason;
 * gaps after their first row must still be represented explicitly as unattached days. */
export function validateCompletedRegistration(ledger:USRegistrationLedger):void {
  if(!validISODate(ledger.opening)||!validISODate(ledger.closing)||ledger.opening>ledger.closing||ledger.opening.slice(0,4)!==ledger.closing.slice(0,4)||ledger.through!==ledger.closing)throw new USRuleError('calendar');
  for(const [id,rows] of Object.entries(ledger.players)){
    if(!id||!Array.isArray(rows)||!rows.length)throw new USRuleError('calendar');
    for(const [i,row] of rows.entries())if(!validISODate(row.from)||!validISODate(row.through)||row.from>row.through||row.from<ledger.opening||row.through>ledger.closing||!['active','majorIL','designated','optioned','minor','unattached'].includes(row.status)||i>0&&row.from!==addCalendarDays(rows[i-1]!.through,1))throw new USRuleError('calendar');
    if(rows.at(-1)!.through!==ledger.closing)throw new USRuleError('calendar');
  }
}

/** Required facts are a separate daily-list record: a generic "minor" status does not identify
 * minor IL, refusal, developmental list, or the separate full-professional-season test. */
export function finalizeUSCareerYear(personnel:USPersonnel,ledger:USRegistrationLedger,facts:Record<string,USCareerYearFacts>):{personnel:USPersonnel;records:USCareerYearRecords} {
  validatePersonnel(personnel);validateCompletedRegistration(ledger);
  const year=Number(ledger.opening.slice(0,4)),next=structuredClone(personnel),records:USCareerYearRecords={};
  const owned=new Set(Object.values(personnel.rights).flat());
  // Include traded/released participants if their career remains in the save. No phantom IDs.
  const participants=new Set([...owned,...Object.keys(ledger.players)]);
  if(Object.keys(facts).some(id=>!participants.has(id)))throw new USRuleError('contract');
  for(const id of participants){
    const career=next.careers[id],player=next.players[id],f=facts[id];
    if(!career||!player||!f||!ledger.players[id]||player.proSince>year||typeof f.majorAppearance!=='boolean'||typeof f.entireSeasonMajorList!=='boolean'||[f.professionalActiveDays,f.professionalInjuredDays,f.minorActiveDays,f.minorInjuredDays,f.minorDevelopmentDays,f.restrictedForRefusalDays].some(n=>!integer(n)||n>366)||f.professionalActiveDays+f.professionalInjuredDays>366)throw new USRuleError('contract');
    const service=playerYearService(ledger,id),existing=career.service.find(s=>s.year===year);
    if(service.optionCreditEvidence==='unverifiedLegacy')throw new USRuleError('contract');
    // Completion is replay-safe, but conflicting recorded history is never overwritten.
    if(existing?.basis==='recorded'&&existing.days!==service.service.days)throw new USRuleError('contract');
    if(f.majorAppearance&&service.majorDays===0||f.entireSeasonMajorList&&f.minorActiveDays+f.minorInjuredDays+f.minorDevelopmentDays>0)throw new USRuleError('contract');
    const professional=fullProfessionalSeason(f.professionalActiveDays,f.professionalInjuredDays);
    career.service=[...career.service.filter(s=>s.year!==year),{...service.service,...(existing?.awardCredit?{awardCredit:existing.awardCredit}:{})}].sort((a,b)=>a.year-b.year);
    if(professional&&!career.professionalSeasons.includes(year))career.professionalSeasons.push(year);
    career.professionalSeasons.sort((a,b)=>a-b);
    career.professionalExperienceSeasons??=[];
    if(hasUSProfessionalExperience(f)&&!career.professionalExperienceSeasons.includes(year))career.professionalExperienceSeasons.push(year);
    career.professionalExperienceSeasons.sort((a,b)=>a-b);
    career.hasMajorExperience ||= f.majorAppearance;
    const majorActiveDays=ledger.players[id]!.filter(r=>r.status==='active').reduce((n,r)=>n+Math.round((Date.parse(r.through)-Date.parse(r.from))/86400000)+1,0);
    records[id]={...f,year,majorServiceDays:service.service.days,majorListDays:service.majorDays,majorActiveDays,optionedDays:service.optionedDays,optionYearUsed:service.optionYearUsed,fullProfessionalSeason:professional,minorContractSeason:creditMinorContractSeason(f)};
  }
  validatePersonnel(next);return {personnel:next,records};
}
