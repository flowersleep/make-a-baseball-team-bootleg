/** The two phases have independent passes and reserve limits. A completed pick
 * is immutable; the live coordinator commits its ownership and cash atomically. */
import {validISODate} from './calendar';
import {USRuleError} from './types';
import {usRule5Date,type USRule5Protection} from './rule5-rules';
import {validateUSDContract,type USDContract} from './personnel';
export type USRule5Phase='major'|'minor';
export interface USRule5Candidate {id:string;clubId:string;eligible:boolean|'unknown';reason:string}
export interface USRule5Pick {
 id:string;fromClub:string;toClub:string;phase:USRule5Phase;round:number;feeUSD:number;date:string;
 /** MLR5(g)(4) return liability refers to the original contract. Preserve it
  * before reserve selection/transfer changes the live UPC and its club. */
 contractAtSelection?:USDContract;
}
export interface USRule5Session {
 version:1;year:number;date:string;filedOn:string;stage:'protection'|USRule5Phase|'complete';
 order:string[];cursor:number;round:number;passed:Record<USRule5Phase,string[]>;
 protections:Record<string,USRule5Protection>;filed:string[];candidates:Record<string,USRule5Candidate>;
 picks:USRule5Pick[];changes:{date:string;id:string;kind:'addition'|'removal'|'expansion';fromClub:string|null;toClub:string|null;reserve:'major'|'minor'|'unprotected'}[];
}
export function createUSRule5Session(year:number,order:readonly string[],protections:Record<string,USRule5Protection>,candidates:readonly USRule5Candidate[]):USRule5Session {
 if(!order.length||new Set(order).size!==order.length||order.some(c=>!protections[c]))throw new USRuleError('clubs');
 const s:USRule5Session={version:1,year,date:usRule5Date(year),filedOn:`${year}-11-18`,stage:'protection',order:[...order],cursor:0,round:1,passed:{major:[],minor:[]},protections:structuredClone(protections),filed:[],candidates:Object.fromEntries(candidates.map(c=>[c.id,{...c}])),picks:[],changes:[]};
 if(Object.keys(s.candidates).length!==candidates.length)throw new USRuleError('roster');validateUSRule5Session(s);return s;
}
export function validateUSRule5Session(s:USRule5Session):void {
 if(!s||s.version!==1||s.date!==usRule5Date(s.year)||s.filedOn!==`${s.year}-11-18`||!['protection','major','minor','complete'].includes(s.stage)||!s.order.length||new Set(s.order).size!==s.order.length||!Number.isSafeInteger(s.cursor)||s.cursor<0||s.cursor>=s.order.length||!Number.isSafeInteger(s.round)||s.round<1)throw new USRuleError('draftState');
 const all=new Set<string>();
 for(const [club,p] of Object.entries(s.protections)){
  if(!club||p.major.length>40||p.minor.length>38||new Set([...p.major,...p.minor]).size!==p.major.length+p.minor.length)throw new USRuleError('roster');
  for(const id of [...p.major,...p.minor]){if(all.has(id)||s.candidates[id]?.clubId!==club)throw new USRuleError('roster');all.add(id)}
 }
 for(const [id,c] of Object.entries(s.candidates))if(id!==c.id||!s.protections[c.clubId]||![true,false,'unknown'].includes(c.eligible)||!c.reason)throw new USRuleError('roster');
 for(const phase of ['major','minor'] as const)if(new Set(s.passed[phase]).size!==s.passed[phase].length||s.passed[phase].some(c=>!s.order.includes(c)))throw new USRuleError('draftState');
 if(new Set(s.filed).size!==s.filed.length||s.filed.some(c=>!s.protections[c])||s.stage!=='protection'&&Object.keys(s.protections).some(c=>!s.filed.includes(c))||new Set(s.picks.map(p=>p.id)).size!==s.picks.length)throw new USRuleError('draftState');
 for(const p of s.picks)if(p.date!==s.date||!['major','minor'].includes(p.phase)||!s.order.includes(p.toClub)||!s.protections[p.fromClub]||p.fromClub===p.toClub||!Number.isSafeInteger(p.round)||p.round<1||p.feeUSD!==(p.phase==='major'?100000:24000)||s.candidates[p.id]?.clubId!==p.toClub)throw new USRuleError('draftPick');
 for(const p of s.picks)if(p.contractAtSelection){validateUSDContract(p.contractAtSelection);if(p.contractAtSelection.clubId!==p.fromClub||!p.contractAtSelection.salaries.some(r=>r.year===s.year+1))throw new USRuleError('contract');}
 for(const c of s.changes)if(!validISODate(c.date)||c.date<s.filedOn||c.date>s.date||!c.id||!['addition','removal','expansion'].includes(c.kind)||!['major','minor','unprotected'].includes(c.reserve)||c.fromClub!==null&&!s.protections[c.fromClub]||c.toClub!==null&&!s.protections[c.toClub])throw new USRuleError('contract');
}
export function nextUSRule5Club(s:USRule5Session):string|null {return s.stage==='major'||s.stage==='minor'?s.order[s.cursor]!:null}
export function availableUSRule5Candidates(s:USRule5Session,club=nextUSRule5Club(s)):USRule5Candidate[]{
 if(!club||s.stage!=='major'&&s.stage!=='minor')return [];
 const selected=new Set(s.picks.map(p=>p.id));
 return Object.values(s.candidates).filter(p=>p.clubId!==club&&s.order.includes(p.clubId)&&p.eligible===true&&!selected.has(p.id)&&!s.protections[p.clubId]!.major.includes(p.id)&&(s.stage==='major'||!s.protections[p.clubId]!.minor.includes(p.id)));
}
export function beginUSRule5Selection(s:USRule5Session):void {
 validateUSRule5Session(s);if(s.stage!=='protection'||Object.keys(s.protections).some(c=>!s.filed.includes(c)))throw new USRuleError('draftState');
 if(Object.values(s.candidates).some(c=>c.eligible==='unknown'&&s.order.includes(c.clubId)&&!s.protections[c.clubId]!.major.includes(c.id)))throw new USRuleError('contract');
 s.stage='major';s.cursor=0;s.round=1;
}
function step(s:USRule5Session):void {
 if(s.stage!=='major'&&s.stage!=='minor')throw new USRuleError('draftState');
 if(s.passed[s.stage].length===s.order.length){s.stage=s.stage==='major'?'minor':'complete';s.cursor=0;s.round=1;return;}
 do{if(++s.cursor===s.order.length){s.cursor=0;s.round++}}while(s.passed[s.stage].includes(s.order[s.cursor]!));
}
export function passUSRule5(s:USRule5Session,club:string):void {
 validateUSRule5Session(s);if(club!==nextUSRule5Club(s)||s.stage!=='major'&&s.stage!=='minor')throw new USRuleError('draftState');
 s.passed[s.stage].push(club);step(s);validateUSRule5Session(s);
}
export function recordUSRule5Pick(s:USRule5Session,club:string,id:string,contractAtSelection?:USDContract):USRule5Pick {
 validateUSRule5Session(s);const c=availableUSRule5Candidates(s,club).find(c=>c.id===id);
 if(club!==nextUSRule5Club(s)||!c||s.stage!=='major'&&s.stage!=='minor')throw new USRuleError('draftPick');
 const target=s.protections[club]![s.stage];if(target.length>=(s.stage==='major'?40:38))throw new USRuleError('roster');
 if(contractAtSelection){validateUSDContract(contractAtSelection);if(contractAtSelection.clubId!==c.clubId||!contractAtSelection.salaries.some(r=>r.year===s.year+1))throw new USRuleError('contract');}
 const pick:USRule5Pick={id,fromClub:c.clubId,toClub:club,phase:s.stage,round:s.round,date:s.date,feeUSD:s.stage==='major'?100000:24000,...(contractAtSelection?{contractAtSelection:structuredClone(contractAtSelection)}:{})};
 for(const lists of Object.values(s.protections)){lists.major=lists.major.filter(p=>p!==id);lists.minor=lists.minor.filter(p=>p!==id)}
 s.protections[club]![s.stage].push(id);s.candidates[id]!.clubId=club;s.picks.push(pick);step(s);validateUSRule5Session(s);return pick;
}
