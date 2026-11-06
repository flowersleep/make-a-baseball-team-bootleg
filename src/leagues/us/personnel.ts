import type { Player } from '../../model/types';
import type { USIdentity } from './identity';
import { serviceTotal, type USServiceSeason } from './service-history';
import { USRuleError } from './types';
import { fortyManMinorMinimum } from './minor-contracts';
import { validISODate } from './calendar';

/** Dollar contracts are independent of the original core's KRW contract field. */
export interface USDContract {
  clubId:string;
  kind:'major'|'minor';
  signedYear:number;
  /** Actual execution date; covered salary year may begin in the following calendar year. */
  signedOn?:string;
  /** A pre-existing weekly guarantee remains a floor after selection to a major contract. */
  salaries:{year:number;majorUSD:number;minorWeeklyUSD:number;minorAnnualUSD?:number}[];
  signingBonusUSD:number;
  noTrade:boolean;
  waivedExpansionProtection:boolean;
  /** Undefined means an older save lacks evidence; payroll must not assume a guarantee. */
  majorSalaryGuaranteed?:boolean;
  /** Separately negotiated guarantee on a returning minor UPC; not a global major-contract cap. */
  minorTerminationGuaranteeUSD?:number;
  /** Earlier terms remain evidence; an explicit QO origin distinguishes its
   * expired previous UPC from a contract amendment or Minor-to-Major conversion. */
  previousTerms?:Omit<USDContract,'previousTerms'>[];
  acceptedQualifyingOffer?:{receiptId:string;playerId:string;clubId:string;date:string;salaryYear:number;annualUSD:number};
}
export interface USProfessionalRecord {
  signedAge:number;
  professionalSeasons:number[];
  /** X1 expansion experience: actual professional activity years, distinct from the
   * 90-day full-season option test. Undefined legacy history requires evidence repair. */
  professionalExperienceSeasons?:number[];
  /** Seasons in which a new major UPC began, not every season covered by a multi-year contract. */
  majorContractStartYears:number[];
  service:USServiceSeason[];
  /** Actual major appearances, not inferred from estimated service or birthplace. */
  hasMajorExperience:boolean;
  /** Persisted when a generated multi-year major UPC is signed before a debut. */
  ppiPreDebutMultiYearMajor?:boolean;
  continuousClubSince:number;
}
export interface USPersonnel {
  players:Record<string,Player>;
  identities:Record<string,USIdentity>;
  careers:Record<string,USProfessionalRecord>;
  contracts:Record<string,USDContract>;
  /** Organization ownership, including players not on the reserve list. */
  rights:Record<string,string[]>;
  reserve40:Record<string,string[]>;
}
const money=(n:number)=>Number.isSafeInteger(n)&&n>=0;
/** Older generated saves copied a Minor UPC bonus into the selected Major UPC.
 * That exact conversion is evidenced by previousTerms. Preserve the saved cash
 * and original terms while excluding the copied amount from a second charge. */
export function currentUSDSigningBonus(contract:USDContract):number {
  const prior=contract.previousTerms?.at(-1);
  return contract.kind==='major'&&contract.majorSalaryGuaranteed===false&&prior?.kind==='minor'&&contract.signingBonusUSD===prior.signingBonusUSD?0:contract.signingBonusUSD;
}
export function validateUSDContract(c:USDContract):void {
  if(!c||!c.clubId||!['major','minor'].includes(c.kind)||!Number.isSafeInteger(c.signedYear)||!money(c.signingBonusUSD)||typeof c.noTrade!=='boolean'||typeof c.waivedExpansionProtection!=='boolean'||!Array.isArray(c.salaries)||!c.salaries.length||new Set(c.salaries.map(row=>row.year)).size!==c.salaries.length||c.salaries.some(row=>!Number.isSafeInteger(row.year)||row.year<c.signedYear||!money(row.majorUSD)||row.majorUSD<780000||!money(row.minorWeeklyUSD)||(row.minorAnnualUSD!==undefined&&!money(row.minorAnnualUSD))||(c.kind==='major'&&(row.minorAnnualUSD??0)<63600)))throw new USRuleError('contract');
  if(c.previousTerms!==undefined){if(!Array.isArray(c.previousTerms))throw new USRuleError('contract');for(const prior of c.previousTerms){if('previousTerms' in prior)throw new USRuleError('contract');validateUSDContract(prior);}}
  const qo=c.acceptedQualifyingOffer;
  if(qo&&(!qo.playerId||!qo.clubId||qo.receiptId!==`qo-contract:${qo.salaryYear}:${qo.playerId}`||!validISODate(qo.date)||qo.date!==c.signedOn||qo.salaryYear!==c.signedYear||Number(qo.date.slice(0,4))+1!==qo.salaryYear||!money(qo.annualUSD)||c.kind!=='major'||c.majorSalaryGuaranteed!==true||c.signingBonusUSD!==0||c.salaries.length!==1||c.salaries[0]!.year!==qo.salaryYear||c.salaries[0]!.majorUSD!==qo.annualUSD||!c.previousTerms?.some(t=>t.kind==='major')||c.previousTerms.some(t=>t.salaries.some(r=>r.year>=qo.salaryYear))))throw new USRuleError('contract');
  if(c.majorSalaryGuaranteed!==undefined&&typeof c.majorSalaryGuaranteed!=='boolean')throw new USRuleError('contract');
  if(c.signedOn!==undefined&&(!validISODate(c.signedOn)||Number(c.signedOn.slice(0,4))>c.signedYear))throw new USRuleError('contract');
  if(c.minorTerminationGuaranteeUSD!==undefined&&!money(c.minorTerminationGuaranteeUSD))throw new USRuleError('contract');
}
/** Check cross-references before a transaction. No partial ownership/contract/40-man changes. */
export function validatePersonnel(s:USPersonnel):void {
  const owned=new Set<string>();
  for(const [club,ids] of Object.entries(s.rights)){
    if(!club||!Array.isArray(ids)||new Set(ids).size!==ids.length)throw new USRuleError('roster');
    const forty=s.reserve40[club];
    if(!forty||forty.length>40||new Set(forty).size!==forty.length||forty.some(id=>!ids.includes(id)))throw new USRuleError('roster');
    for(const id of ids){
      const player=s.players[id],career=s.careers[id],contract=s.contracts[id];
      if(owned.has(id)||!player||player.id!==id||player.teamId!==club||player.status!=='active'||!s.identities[id]||!career||!contract||contract.clubId!==club)throw new USRuleError('roster');
      validateUSDContract(contract);serviceTotal(career.service);
      if(career.ppiPreDebutMultiYearMajor!==undefined&&typeof career.ppiPreDebutMultiYearMajor!=='boolean')throw new USRuleError('contract');
      if(!Number.isSafeInteger(career.signedAge)||career.signedAge<0||!Number.isSafeInteger(career.continuousClubSince)||[career.professionalSeasons,career.majorContractStartYears].some(years=>!Array.isArray(years)||new Set(years).size!==years.length||years.some(y=>!Number.isSafeInteger(y)))||typeof career.hasMajorExperience!=='boolean'||(forty.includes(id)&&contract.kind!=='major'))throw new USRuleError('contract');
      if(career.professionalExperienceSeasons!==undefined&&(!Array.isArray(career.professionalExperienceSeasons)||new Set(career.professionalExperienceSeasons).size!==career.professionalExperienceSeasons.length||career.professionalExperienceSeasons.some(y=>!Number.isSafeInteger(y))))throw new USRuleError('contract');
      owned.add(id);
    }
  }
  if(Object.keys(s.reserve40).some(id=>!Object.hasOwn(s.rights,id))||Object.values(s.players).some(p=>p.status==='active'&&p.teamId&&!owned.has(p.id))||Object.keys(s.contracts).some(id=>!owned.has(id)))throw new USRuleError('roster');
}

/** Reserve selection keeps negotiated guarantees while adding the official split-contract floor. */
export function selectedMajorContract(contract:USDContract,career:USProfessionalRecord,year:number,selectionDate?:string):{contract:USDContract;career:USProfessionalRecord} {
  validateUSDContract(contract);
  if(selectionDate!==undefined&&(!validISODate(selectionDate)||Number(selectionDate.slice(0,4))!==year))throw new USRuleError('calendar');
  if(!contract.salaries.some(row=>row.year===year))throw new USRuleError('contract');
  const starts=contract.kind==='major'?[...career.majorContractStartYears]:[...new Set([...career.majorContractStartYears,year])];
  if(!starts.length)throw new USRuleError('contract');
  const latest=Math.max(...starts),minimum=fortyManMinorMinimum(serviceTotal(career.service).total>0,starts.some(y=>y<latest));
  const {previousTerms,...oldTerms}=contract;
  // Reserve selection creates no additional signing bonus. The already signed
  // Minor UPC (and its original bonus) remains in previousTerms and dated cash.
  const next:USDContract=contract.kind==='minor'?{...contract,kind:'major',signedYear:year,signingBonusUSD:0,...(selectionDate?{signedOn:selectionDate}:{}),previousTerms:[...(previousTerms??[]),structuredClone(oldTerms)],salaries:contract.salaries.filter(row=>row.year>=year).map(row=>({...row,minorAnnualUSD:Math.max(row.minorAnnualUSD??0,minimum)}))}:{...contract,salaries:contract.salaries.map(row=>row.year<year?row:{...row,minorAnnualUSD:Math.max(row.minorAnnualUSD??0,minimum)})};
  validateUSDContract(next);
  return {contract:next,career:{...career,majorContractStartYears:starts.sort((a,b)=>a-b),...(!career.hasMajorExperience&&next.salaries.filter(row=>row.year>=year).length>1?{ppiPreDebutMultiYearMajor:true}:{})}};
}
