/** International first contracts. Dates, bonus demands, budgets and entry rights are
 * explicit inputs; published pool limits never become fictional cash in a club account. */
import {draftContracts,type Difficulty} from '../../draftroom';
import type {USUnsignedProspect} from './prospect-supply';
import {usInternationalWindow,chargeUSInternationalPool,remainingUSInternationalPool,type USInternationalPool} from './amateur-rules';
import {entryQualificationsMet} from './entry-eligibility';
import {prepareUSFirstEntry} from './entry-record';
import {MINOR_WEEKLY_USD_2026} from './minor-contracts';
import {MAJOR_MINIMUM_USD_2026} from './contracts';
import {validISODate} from './calendar';
import {USRuleError,type MinorLevel} from './types';
import type {USAmateurSigning} from './draft-session';

export interface USInternationalProspect extends USUnsignedProspect {askUSD:number}
export interface USInternationalOffer {
 clubId:string;askUSD:number;status:'counter'|'accepted'|'refused'|'withdrawn';acceptedUSD?:number;
 history:{date:string;bonusUSD:number;response:'signed'|'counter'|'refused';counterUSD?:number}[];
}
export interface USInternationalSession {
 version:1;seed:string;year:number;clockDate:string;closed:boolean;negotiationUnitUSD:number;
 clubs:string[];activeFrom:Record<string,string>;openingPools:Record<string,USInternationalPool>;pools:Record<string,USInternationalPool>;
 prospects:Record<string,USInternationalProspect>;offers:Record<string,Record<string,USInternationalOffer>>;
 signed:Record<string,{clubId:string;date:string;bonusUSD:number;poolChargeUSD:number;level:MinorLevel}>;
}
export type USInternationalSigning=Omit<USAmateurSigning,'slot'>;
const money=(n:number)=>Number.isSafeInteger(n)&&n>=0;

export function createUSInternationalSession(input:{seed:string;year:number;openedOn:string;negotiationUnitUSD:number;activeFrom:Record<string,string>;pools:Record<string,USInternationalPool>;prospects:USInternationalProspect[]}):USInternationalSession {
 const {seed,year,openedOn,negotiationUnitUSD,activeFrom,pools,prospects}=input,clubs=Object.keys(activeFrom).sort();
 if(!seed||!Number.isSafeInteger(year)||!validISODate(openedOn)||Number(openedOn.slice(0,4))!==year||openedOn.slice(5)<'01-15'||openedOn.slice(5)>'12-15'||!money(negotiationUnitUSD)||negotiationUnitUSD===0||![30,32].includes(clubs.length)||clubs.length!==Object.keys(pools).length)throw new USRuleError('contract');
 for(const c of clubs){if(!validISODate(activeFrom[c]!)||Number(activeFrom[c]!.slice(0,4))!==year||activeFrom[c]!.slice(5)>'12-15'||!pools[c])throw new USRuleError('contract');remainingUSInternationalPool(pools[c]!)}
 if(new Set(prospects.map(p=>p.player.id)).size!==prospects.length)throw new USRuleError('contract');
 for(const p of prospects)if(!p.player.id||p.player.status!=='amateur'||p.player.teamId||p.player.contract||p.player.career.length||p.eligibility.residency!=='internationalRegion'||!entryQualificationsMet(p.eligibility,p.player.birthday)||!p.registration||!usInternationalWindow(openedOn,p.registration)||!money(p.askUSD)||p.askUSD===0)throw new USRuleError('contract');
 return {version:1,seed,year,clockDate:openedOn,closed:false,negotiationUnitUSD,clubs,activeFrom:{...activeFrom},openingPools:structuredClone(pools),pools:structuredClone(pools),prospects:Object.fromEntries(prospects.map(p=>[p.player.id,structuredClone(p)])),offers:{},signed:{}};
}
function atDate(s:USInternationalSession,club:string,id:string,date:string):USInternationalProspect {
 const p=s.prospects[id];
 if(s.closed||!p||s.signed[id]||!s.clubs.includes(club)||!validISODate(date)||date<s.clockDate||date<s.activeFrom[club]!||!p.registration||!usInternationalWindow(date,p.registration))throw new USRuleError('contract');
 return p;
}
/** Source bonus-response probabilities and final counter rule, with explicit USD rounding. */
export function submitUSInternationalOffer(s:USInternationalSession,club:string,id:string,bonusUSD:number,date:string,difficulty:Difficulty,availableCashUSD:number):USInternationalSession {
 const p=atDate(s,club,id,date),prior=s.offers[id]?.[club];
 if(!money(bonusUSD)||!money(availableCashUSD)||bonusUSD>availableCashUSD||!['easy','normal','hard'].includes(difficulty)||prior&&!['counter','accepted'].includes(prior.status)||prior?.status==='accepted'&&bonusUSD<prior.acceptedUSD!)throw new USRuleError('contract');
 chargeUSInternationalPool(s.pools[club]!,bonusUSD);
 const askUSD=prior?.askUSD??p.askUSD,unit=s.negotiationUnitUSD;
 const response=prior?.status==='accepted'?{result:'signed' as const}:prior?{result:bonusUSD>=askUSD?'signed' as const:'refused' as const}:bonusUSD===0?{result:'refused' as const}:draftContracts.respond({id,intent:p.negotiationIntent},bonusUSD/unit,askUSD/unit,difficulty,false,`${s.seed}|us-international|${s.year}|${club}`);
 const counterUSD=response.result==='counter'?Math.round(response.counter!*unit):undefined;
 const next:USInternationalOffer={clubId:club,askUSD:counterUSD??askUSD,status:response.result==='signed'?'accepted':response.result,history:[...(prior?.history??[]),{date,bonusUSD,response:response.result,...(counterUSD!==undefined?{counterUSD}:{})}],...(response.result==='signed'?{acceptedUSD:prior?.status==='counter'?askUSD:bonusUSD}:{})};
 return {...s,clockDate:date,offers:{...s.offers,[id]:{...s.offers[id],[club]:next}}};
}
/** Same equal-offer ordering as the source FA selector: stable club-id order.
 * No prior-club loyalty applies to a first professional contract. */
export function leadingUSInternationalOffer(s:USInternationalSession,id:string):USInternationalOffer|null {
 return Object.values(s.offers[id]??{}).filter(o=>o.status==='accepted').sort((a,b)=>b.acceptedUSD!-a.acceptedUSD!||a.clubId.localeCompare(b.clubId,'en'))[0]??null;
}
export function withdrawUSInternationalOffer(s:USInternationalSession,club:string,id:string,date:string):USInternationalSession {
 atDate(s,club,id,date);const prior=s.offers[id]?.[club];if(!prior||!['counter','accepted'].includes(prior.status))throw new USRuleError('contract');
 return {...s,clockDate:date,offers:{...s.offers,[id]:{...s.offers[id],[club]:{...prior,status:'withdrawn'}}}};
}
/** Ownership, bonus payment and first-minor-term ledger are committed by the caller
 * together with this returned session. Pool authority alone cannot pay a contract. */
export function finalizeUSInternationalSigning(s:USInternationalSession,club:string,id:string,date:string,input:{availableCashUSD:number;ownedCount:number;maximumOwned:number;level:MinorLevel}):{session:USInternationalSession;signing:USInternationalSigning} {
 const p=atDate(s,club,id,date),offer=leadingUSInternationalOffer(s,id);
 if(!offer||offer.clubId!==club||!money(input.availableCashUSD)||input.availableCashUSD<offer.acceptedUSD!||!money(input.ownedCount)||!Number.isSafeInteger(input.maximumOwned)||input.maximumOwned<1||input.ownedCount>=input.maximumOwned||!Object.hasOwn(MINOR_WEEKLY_USD_2026,input.level))throw new USRuleError('contract');
 const bonusUSD=offer.acceptedUSD!,pool=chargeUSInternationalPool(s.pools[club]!,bonusUSD),prepared=prepareUSFirstEntry(s.seed,p.player,p.identity,date,'recorded-action',p.eligibility),year=Number(date.slice(0,4));
 prepared.player.status='active';prepared.player.teamId=club;
 const signing:USInternationalSigning={...prepared,identity:structuredClone(p.identity),career:{signedAge:prepared.entry.signedAge,professionalSeasons:[],professionalExperienceSeasons:[],majorContractStartYears:[],service:[{year,days:0,basis:'recorded'}],hasMajorExperience:false,continuousClubSince:year},contract:{clubId:club,kind:'minor',signedYear:year,signedOn:date,salaries:[{year,majorUSD:MAJOR_MINIMUM_USD_2026,minorWeeklyUSD:MINOR_WEEKLY_USD_2026[input.level]}],signingBonusUSD:bonusUSD,majorSalaryGuaranteed:false,noTrade:false,waivedExpansionProtection:false},bonusUSD,level:input.level};
 const receipt={clubId:club,date,bonusUSD,poolChargeUSD:pool.chargedUSD-s.pools[club]!.chargedUSD,level:input.level};
 return {session:{...s,clockDate:date,pools:{...s.pools,[club]:pool},signed:{...s.signed,[id]:receipt}},signing};
}
export function closeUSInternationalSession(s:USInternationalSession,date:string):USInternationalSession {
 if(s.closed||!validISODate(date)||date<s.clockDate||date<=`${s.year}-12-15`)throw new USRuleError('calendar');
 return {...s,clockDate:date,closed:true};
}
export function checkUSInternationalSession(s:USInternationalSession):boolean {
 try{
  if(s.version!==1||!validISODate(s.clockDate)||typeof s.closed!=='boolean'||s.closed!== (s.clockDate>`${s.year}-12-15`))return false;
  createUSInternationalSession({seed:s.seed,year:s.year,openedOn:`${s.year}-01-15`,negotiationUnitUSD:s.negotiationUnitUSD,activeFrom:s.activeFrom,pools:s.pools,prospects:Object.values(s.prospects)});
  if(s.clubs.join('|')!==Object.keys(s.activeFrom).sort().join('|'))return false;
  for(const [id,offers] of Object.entries(s.offers))for(const [club,o] of Object.entries(offers)){
   if(!s.prospects[id]||!s.clubs.includes(club)||o.clubId!==club||!['counter','accepted','refused','withdrawn'].includes(o.status)||!money(o.askUSD)||!o.history.length||o.status==='accepted'&&(!money(o.acceptedUSD!)||o.acceptedUSD===0))return false;
   let ask=s.prospects[id]!.askUSD,accepted:number|undefined,last:USInternationalOffer['status']|undefined;
   for(const [i,h] of o.history.entries()){
    if(!validISODate(h.date)||h.date>s.clockDate||h.date<s.activeFrom[club]!||!usInternationalWindow(h.date,s.prospects[id]!.registration!)||i>0&&h.date<o.history[i-1]!.date||!money(h.bonusUSD)||!['signed','counter','refused'].includes(h.response)||h.response==='counter'&&(!money(h.counterUSD!)||!h.counterUSD)||h.response!=='counter'&&h.counterUSD!==undefined||last==='refused')return false;
    if(last==='accepted'&&(h.response!=='signed'||h.bonusUSD<accepted!))return false;
    if(last==='counter'&&(h.response!==(h.bonusUSD>=ask?'signed':'refused')))return false;
    if(h.response==='signed'){accepted=last==='counter'?ask:h.bonusUSD;if(!accepted)return false;last='accepted'}
    else if(h.response==='counter'){if(i!==0)return false;ask=h.counterUSD!;accepted=undefined;last='counter'}
    else{accepted=undefined;last='refused'}
   }
   if(o.askUSD!==ask||o.acceptedUSD!==accepted||o.status!==last&&(o.status!=='withdrawn'||!['counter','accepted'].includes(last!)))return false;
  }
  for(const [id,r] of Object.entries(s.signed)){
   const p=s.prospects[id],o=s.offers[id]?.[r.clubId];if(!p?.registration||!usInternationalWindow(r.date,p.registration)||r.date>s.clockDate||r.date<s.activeFrom[r.clubId]!||o?.status!=='accepted'||r.bonusUSD!==o.acceptedUSD||r.poolChargeUSD!==(r.bonusUSD<=10000?0:r.bonusUSD)||!Object.hasOwn(MINOR_WEEKLY_USD_2026,r.level))return false;
  }
  for(const club of s.clubs){
   const before=s.openingPools[club],now=s.pools[club];if(!before||!now)return false;remainingUSInternationalPool(before);
   if(before.initialUSD!==now.initialUSD||before.acquiredUSD!==now.acquiredUSD||before.tradedAwayUSD!==now.tradedAwayUSD||before.chargedUSD+Object.values(s.signed).filter(r=>r.clubId===club).reduce((n,r)=>n+r.poolChargeUSD,0)!==now.chargedUSD)return false;
  }
  return true;
 }catch{return false;}
}
