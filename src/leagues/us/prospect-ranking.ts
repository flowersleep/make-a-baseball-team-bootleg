/** DP1 substitutes one saved fictional public ranking for the external two-of-three
 * lists. Eligibility facts remain separate from the public ability ranking. */
import {rng} from '../../draftroom';
import {futureValue,currentValue} from '../../league/players';
import type {Player} from '../../model/types';
import {validISODate} from './calendar';
import {USRuleError} from './types';
export interface USRookieFacts {atBats:number|null;pitchingOuts:number|null;activeDays:number|null}
export function usRookieEligibility(f:USRookieFacts):'eligible'|'ineligible'|'unknown' {
 if(!f||Object.values(f).some(n=>n!==null&&(!Number.isSafeInteger(n)||n<0)))throw new USRuleError('contract');
 if(f.atBats!==null&&f.atBats>130||f.pitchingOuts!==null&&f.pitchingOuts>150||f.activeDays!==null&&f.activeDays>45)return 'ineligible';
 return Object.values(f).some(n=>n===null)?'unknown':'eligible';
}
export interface USPPIEligibilityFacts {
 rookie:USRookieFacts;priorServiceDays:number|null;
 internationalPoolExempt:boolean|null;extendedFreeAgent:boolean|null;preDebutMultiYearMajorContract:boolean|null;
 receiptId:string;
}
export function usPPIInitialEligibility(f:USPPIEligibilityFacts):'eligible'|'ineligible'|'unknown' {
 if(!f?.receiptId||f.priorServiceDays!==null&&(!Number.isSafeInteger(f.priorServiceDays)||f.priorServiceDays<0)||[f.internationalPoolExempt,f.extendedFreeAgent,f.preDebutMultiYearMajorContract].some(n=>n!==null&&typeof n!=='boolean'))throw new USRuleError('contract');
 const rookie=usRookieEligibility(f.rookie);
 // MLR4(l)(1)(A) says60 or less. The 2026 FAQ also describes exceeding60
 // as disqualifying; its earlier "fewer than60" shorthand is not used here.
 if(rookie==='ineligible'||f.priorServiceDays!==null&&f.priorServiceDays>60||f.internationalPoolExempt||f.extendedFreeAgent||f.preDebutMultiYearMajorContract)return 'ineligible';
 return rookie==='unknown'||f.priorServiceDays===null||[f.internationalPoolExempt,f.extendedFreeAgent,f.preDebutMultiYearMajorContract].some(n=>n===null)?'unknown':'eligible';
}
export interface USProspectRanking {
 version:1;policy:'DP1';year:number;publishedOn:string;seed:string;
 rows:{id:string;rank:number;futureValue:number;currentValue:number;draw:number;facts:USPPIEligibilityFacts}[];
 /** Missing historical evidence is visible and never converted into rookie eligibility. */
 unresolved:string[];
}
export function createUSProspectRanking(input:{seed:string;year:number;publishedOn:string;openingDate:string;players:Record<string,Player>;facts:Record<string,USPPIEligibilityFacts>}):USProspectRanking {
 const {seed,year,publishedOn,openingDate,players,facts}=input;
 if(!seed||!Number.isSafeInteger(year)||!validISODate(publishedOn)||!validISODate(openingDate)||publishedOn>=openingDate||Number(publishedOn.slice(0,4))!==year)throw new USRuleError('calendar');
 const rows:USProspectRanking['rows']=[],unresolved:string[]=[];
 for(const [id,f] of Object.entries(facts)){
  const p=players[id];if(!p||p.status!=='active'||!p.teamId)throw new USRuleError('roster');
  const eligibility=usPPIInitialEligibility(f);if(eligibility==='unknown'){unresolved.push(id);continue}if(eligibility==='ineligible')continue;
  rows.push({id,rank:0,futureValue:futureValue(p),currentValue:currentValue(p),draw:rng(`${seed}|us-ppi-ranking|${year}|${id}`)(),facts:structuredClone(f)});
 }
 rows.sort((a,b)=>b.futureValue-a.futureValue||b.currentValue-a.currentValue||a.draw-b.draw||a.id.localeCompare(b.id,'en'));
 return {version:1,policy:'DP1',year,publishedOn,seed,rows:rows.slice(0,100).map((r,i)=>({...r,rank:i+1})),unresolved:unresolved.sort()};
}
export function validateUSProspectRanking(r:USProspectRanking):void {
 if(!r||r.version!==1||r.policy!=='DP1'||!r.seed||!Number.isSafeInteger(r.year)||!validISODate(r.publishedOn)||Number(r.publishedOn.slice(0,4))!==r.year||!Array.isArray(r.rows)||r.rows.length>100||!Array.isArray(r.unresolved)||new Set([...r.rows.map(p=>p.id),...r.unresolved]).size!==r.rows.length+r.unresolved.length)throw new USRuleError('contract');
 for(const [i,p] of r.rows.entries())if(!p.id||p.rank!==i+1||usPPIInitialEligibility(p.facts)!=='eligible'||![p.futureValue,p.currentValue].every(n=>Number.isFinite(n)&&n>=20&&n<=80)||p.draw!==rng(`${r.seed}|us-ppi-ranking|${r.year}|${p.id}`)()||i>0&&(r.rows[i-1]!.futureValue<p.futureValue||r.rows[i-1]!.futureValue===p.futureValue&&(r.rows[i-1]!.currentValue<p.currentValue||r.rows[i-1]!.currentValue===p.currentValue&&r.rows[i-1]!.draw>p.draw)))throw new USRuleError('contract');
}
