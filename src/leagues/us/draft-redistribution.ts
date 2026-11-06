/** F50 and Tax-DC1, adopted by the user. These are identified game policies,
 * not a claim to reproduce the unpublished club-specific revenue formula. */
import {rng} from '../../draftroom';
import {USRuleError} from './types';
export interface USForfeitureLotteryClub {id:string;wins:number|null;losses:number|null;commercialRevenueUSD:number|null}
export interface USForfeitureDraw {
 policy:'F50';seed:string;weights:{id:string;recordScore:number;revenueScore:number;weight:number;estimated:boolean}[];
 priorWinners:string[];picks:{awardId:string;clubId:string;roll:number;eligible:string[]}[];
}
function rankScores(rows:readonly USForfeitureLotteryClub[],value:(r:USForfeitureLotteryClub)=>number|null):Record<string,number>{
 const known=rows.map(r=>value(r)).filter((v):v is number=>v!==null),n=rows.length;
 return Object.fromEntries(rows.map(r=>{
  const v=value(r);if(v===null||known.length<2)return [r.id,(n+1)/2];
  const lower=known.filter(x=>x<v).length,equal=known.filter(x=>x===v).length;
  // Map the observed rank range onto the full eligible field. An unknown
  // expansion record contributes the midpoint, never zero-revenue advantage.
  return [r.id,n-(lower+(equal-1)/2)*(n-1)/(known.length-1)];
 }));
}
export function drawUSForfeitedPicks(seed:string,clubs:readonly USForfeitureLotteryClub[],awardIds:readonly string[],priorWinners:readonly string[]=[]):USForfeitureDraw {
 if(!seed||!clubs.length||new Set(clubs.map(c=>c.id)).size!==clubs.length||new Set(awardIds).size!==awardIds.length||awardIds.some(a=>!a)||new Set(priorWinners).size!==priorWinners.length)throw new USRuleError('draftState');
 for(const c of clubs){
  const missing=c.wins===null;
  if(!c.id||missing!==(c.losses===null)||missing!==(c.commercialRevenueUSD===null)||
   [c.wins,c.losses,c.commercialRevenueUSD].some(n=>n!==null&&(!Number.isSafeInteger(n)||n<0))||
   c.wins!==null&&c.wins+(c.losses??0)===0)throw new USRuleError('draftState');
 }
 const record=rankScores(clubs,c=>c.wins===null?null:c.wins/(c.wins+c.losses!)),revenue=rankScores(clubs,c=>c.commercialRevenueUSD);
 const sum=(r:Record<string,number>)=>Object.values(r).reduce((a,b)=>a+b,0),rs=sum(record),vs=sum(revenue);
 const weights=clubs.map(c=>({id:c.id,recordScore:record[c.id]!,revenueScore:revenue[c.id]!,weight:record[c.id]!/rs/2+revenue[c.id]!/vs/2,estimated:c.wins===null}));
 const result:USForfeitureDraw={policy:'F50',seed,weights,priorWinners:[...priorWinners],picks:[]},random=rng(seed),won=new Set(priorWinners.filter(c=>clubs.some(r=>r.id===c)));
 for(const awardId of awardIds){
  if(won.size===clubs.length)won.clear();const eligible=weights.filter(c=>!won.has(c.id)),roll=random(),total=eligible.reduce((n,c)=>n+c.weight,0);let threshold=roll*total,winner=eligible.at(-1)!;
  for(const c of eligible){threshold-=c.weight;if(threshold<0){winner=c;break}}
  result.picks.push({awardId,clubId:winner.id,roll,eligible:eligible.map(c=>c.id)});won.add(winner.id);
 }return result;
}
export interface USDraftTaxClub {id:string;payee:boolean;poolUSD:number;overageUSD:number;taxCents:number}
export function distributeUSDraftPoolTax(seed:string,clubs:readonly USDraftTaxClub[]){
 if(!seed||!clubs.length||new Set(clubs.map(c=>c.id)).size!==clubs.length||clubs.some(c=>!c.id||typeof c.payee!=='boolean'||[c.poolUSD,c.overageUSD,c.taxCents].some(n=>!Number.isSafeInteger(n)||n<0)))throw new USRuleError('contract');
 const totalTaxCents=clubs.reduce((n,c)=>n+c.taxCents,0),payees=clubs.filter(c=>c.payee),tieDraws:Record<string,number>={};
 let recipients=payees.filter(c=>!c.overageUSD);
 const tie=(id:string)=>tieDraws[id]??=rng(`${seed}|tax-cutoff|${id}`)();
 if(!Number.isSafeInteger(totalTaxCents))throw new USRuleError('contract');
 const ratio=(a:USDraftTaxClub,b:USDraftTaxClub)=>{
  // Positive spending over a zero pool is unbounded, not a one-dollar pool.
  if(!a.poolUSD||!b.poolUSD)return Number(!a.poolUSD)-Number(!b.poolUSD);
  const difference=BigInt(a.overageUSD)*BigInt(b.poolUSD)-BigInt(b.overageUSD)*BigInt(a.poolUSD);
  return difference<0n?-1:difference>0n?1:0;
 };
 if(!recipients.length&&totalTaxCents)recipients=[...payees].sort((a,b)=>ratio(a,b)||tie(a.id)-tie(b.id)||a.id.localeCompare(b.id,'en')).slice(0,6);
 if(totalTaxCents&&!recipients.length)throw new USRuleError('contract');
 // Keep the exact equal share in the receipt. Annual whole-dollar cash
 // settlement has its own rounding and must never silently discard the tax.
 return {policy:'Tax-DC1' as const,seed,totalTaxCents,recipients:recipients.map(c=>c.id),equalShare:{numeratorCents:totalTaxCents,denominator:recipients.length},tieDraws};
}
