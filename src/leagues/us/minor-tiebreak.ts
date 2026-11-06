import type {USScore} from './season';
import {USRuleError,type MinorLevel} from './types';
import {rng} from '../../draftroom';
export interface USMinorTieStep {criterion:'record'|'headToHead'|'recent';games?:number;records:Record<string,{wins:number;games:number}>;remaining:string[]}
export type USMinorTieDecision={status:'resolved';winner:string;steps:USMinorTieStep[];draw?:{seed:string;candidates:string[];winner:string}}|{status:'unresolved';reason:'missingGames'|'exhausted';candidates:string[];steps:USMinorTieStep[]};
export interface USMinorTiePolicy {recent:'last20'|'extend';exhausted:'draw'|'unresolved'}
/** Record scope may be a half; recent comparisons use all games available through that half.
 * H2H is skipped when groups have no scheduled meetings. Absent overall data never becomes a draw. */
export function resolveUSMinorPlace(ids:readonly string[],scores:readonly USScore[],level:MinorLevel,seed:string,policy:USMinorTiePolicy,from?:string,through?:string):USMinorTieDecision {
 if(!ids.length||new Set(ids).size!==ids.length||!seed||!['last20','extend'].includes(policy.recent)||!['draw','unresolved'].includes(policy.exhausted))throw new USRuleError('clubs');
 const all=scores.filter(g=>g.level===level&&(!through||g.date<=through)).sort((a,b)=>a.date.localeCompare(b.date)||(a.gameNumber??1)-(b.gameNumber??1)),scope=all.filter(g=>!from||g.date>=from),steps:USMinorTieStep[]=[];
 const record=(id:string,games:readonly USScore[])=>({wins:games.filter(g=>g.home===id?g.hs>g.as:g.as>g.hs).length,games:games.length});
 let candidates=[...ids].sort((a,b)=>a.localeCompare(b,'en'));
 const best=(criterion:USMinorTieStep['criterion'],get:(id:string)=>USScore[],games?:number)=>{
  const records=Object.fromEntries(candidates.map(id=>[id,record(id,get(id))]));
  if(candidates.some(id=>!records[id]!.games))return false;
  const winner=candidates.reduce((a,b)=>records[a]!.wins*records[b]!.games>=records[b]!.wins*records[a]!.games?a:b),w=records[winner]!;
  candidates=candidates.filter(id=>records[id]!.wins*w.games===w.wins*records[id]!.games);steps.push({criterion,...(games?{games}:{}),records,remaining:[...candidates]});return true;
 };
 const own=(id:string,list:readonly USScore[])=>list.filter(g=>g.home===id||g.away===id);
 if(!best('record',id=>own(id,scope)))return {status:'unresolved',reason:'missingGames',candidates,steps};
 if(candidates.length===1)return {status:'resolved',winner:candidates[0]!,steps};
 const head=new Set(candidates);best('headToHead',id=>own(id,scope).filter(g=>head.has(g.home)&&head.has(g.away)));
 if(candidates.length===1)return {status:'resolved',winner:candidates[0]!,steps};
 const limit=policy.recent==='last20'?20:Math.max(...candidates.map(id=>own(id,all).length));
 for(let n=20;n<=Math.max(20,limit);n++){
  best('recent',id=>own(id,all).slice(-n),n);if(candidates.length===1)return {status:'resolved',winner:candidates[0]!,steps};
 }
 if(policy.exhausted==='unresolved')return {status:'unresolved',reason:'exhausted',candidates,steps};
 candidates.sort((a,b)=>a.localeCompare(b,'en'));const drawSeed=JSON.stringify(['us-minor-tie-v1',seed,level,from??null,through??null,candidates]);
 const winner=candidates[Math.floor(rng(drawSeed)()*candidates.length)]!;
 return {status:'resolved',winner,steps,draw:{seed:drawSeed,candidates,winner}};
}
