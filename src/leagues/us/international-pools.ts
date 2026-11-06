/** DI1 game baseline and CBA XX(B)(4)(c) deductions/redistribution. A pool is
 * signing authority, never club cash. Fractional equal shares are retained in
 * the receipt; integer-dollar bonuses cannot spend a fractional remainder. */
import type {USInternationalPool} from './amateur-rules';
import type {USQOSigningReceipt} from './qualifying-offers';
import {validISODate} from './calendar';
import {USRuleError} from './types';
export const US_DI1_POOLS={ordinary:6679200,A:7357100,B:8034900} as const;
export interface USInternationalAllocation {
 version:1;year:number;basis:'DI1+CBA-XX-B-4-c';
 clubs:Record<string,{previousCB:'A'|'B'|null;firstYear:boolean;baseUSD:number;newPenaltyUSD:number;priorCarryUSD:number;deductedUSD:number;carryUSD:number;redistribution:{totalUSD:number;recipients:number};pool:USInternationalPool}>;
 penaltyReceiptIds:string[];
}
export function usQOInternationalPeriod(date:string):number {
 if(!validISODate(date))throw new USRuleError('calendar');
 const y=Number(date.slice(0,4));return date<`${y}-01-15`?y:y+1;
}
export function allocateUSInternationalPools(input:{year:number;clubs:{id:string;previousCB:'A'|'B'|null;firstYear:boolean}[];signings:readonly USQOSigningReceipt[];priorCarry?:Record<string,number>}):USInternationalAllocation {
 const {year,clubs}=input;
 if(!Number.isSafeInteger(year)||![30,32].includes(clubs.length)||new Set(clubs.map(c=>c.id)).size!==clubs.length)throw new USRuleError('clubs');
 const rows:USInternationalAllocation['clubs']={};
 for(const c of clubs){
  if(!c.id||![null,'A','B'].includes(c.previousCB)||typeof c.firstYear!=='boolean')throw new USRuleError('clubs');
  const priorCarryUSD=input.priorCarry?.[c.id]??0;
  if(!Number.isSafeInteger(priorCarryUSD)||priorCarryUSD<0)throw new USRuleError('contract');
  rows[c.id]={previousCB:c.previousCB,firstYear:c.firstYear,baseUSD:US_DI1_POOLS[c.firstYear?'ordinary':c.previousCB??'ordinary'],newPenaltyUSD:0,priorCarryUSD,deductedUSD:0,carryUSD:0,redistribution:{totalUSD:0,recipients:0},pool:{initialUSD:0,acquiredUSD:0,tradedAwayUSD:0,chargedUSD:0}};
 }
 const penaltyReceiptIds:string[]=[];
 for(const s of input.signings){
  if(!s.compensation||!s.compensation.penalty.internationalUSD||usQOInternationalPeriod(s.date)!==year)continue;
  if(!rows[s.toClub]||penaltyReceiptIds.includes(s.id)||![500000,1000000].includes(s.compensation.penalty.internationalUSD))throw new USRuleError('contract');
  penaltyReceiptIds.push(s.id);rows[s.toClub]!.newPenaltyUSD+=s.compensation.penalty.internationalUSD;
 }
 let totalUSD=0;const receivers:string[]=[];
 for(const [id,c] of Object.entries(rows)){
  const due=c.priorCarryUSD+c.newPenaltyUSD;c.deductedUSD=Math.min(c.baseUSD,due);c.carryUSD=due-c.deductedUSD;totalUSD+=c.deductedUSD;
  if(due===0)receivers.push(id);
 }
 // No arbitrary recipient can be invented if every club forfeits its pool.
 if(totalUSD&&!receivers.length)throw new USRuleError('contract');
 for(const [id,c] of Object.entries(rows)){
  c.redistribution={totalUSD:receivers.includes(id)?totalUSD:0,recipients:receivers.includes(id)?receivers.length:0};
  c.pool.initialUSD=c.baseUSD-c.deductedUSD+(c.redistribution.recipients?c.redistribution.totalUSD/c.redistribution.recipients:0);
 }
 return {version:1,year,basis:'DI1+CBA-XX-B-4-c',clubs:rows,penaltyReceiptIds:penaltyReceiptIds.sort()};
}
export function validateUSInternationalAllocations(rows:readonly USInternationalAllocation[],signings:readonly USQOSigningReceipt[]):void {
 let priorCarry:Record<string,number>={},last:number|undefined;
 for(const row of rows){
  if(row.version!==1||row.basis!=='DI1+CBA-XX-B-4-c'||last!==undefined&&row.year!==last+1)throw new USRuleError('contract');
  const expected=allocateUSInternationalPools({year:row.year,clubs:Object.entries(row.clubs).map(([id,c])=>({id,previousCB:c.previousCB,firstYear:c.firstYear})),signings,priorCarry});
  if(JSON.stringify(expected)!==JSON.stringify(row))throw new USRuleError('contract');
  priorCarry=Object.fromEntries(Object.entries(row.clubs).map(([id,c])=>[id,c.carryUSD]));last=row.year;
 }
}
