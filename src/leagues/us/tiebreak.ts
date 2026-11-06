/** 2026 MLB tie procedures, expressed against fictional club IDs and saved regular-season results.
 * Source: https://www.mlb.com/news/mlb-playoff-tiebreaker-rules (2026-09-08).
 * User-approved extension: apply the multi-club criteria to five or more clubs, then persist
 * a seeded draw if every available comparison is tied. Missing games never trigger a draw.
 */
import {USRuleError,type USClub,type USLeague} from './types';
import {validISODate} from './calendar';
import type {USScore} from './season';
import {validateClubs} from './schedule';
import {US_RULES} from './rules';
import {rng} from '../../draftroom';
import {orderUSFixtures} from './fixtures';

export interface USTieContext {
 clubs:readonly USClub[];scores:readonly USScore[];
 /** First date after the actual All-Star break, not the mathematical halfway point. */
 secondHalfStart:string;
 drawSeed:string;
}
export type USTieReason='record'|'headToHead'|'allSeries'|'division'|'league'|'afterBreak'|'precedingGames'|'draw';
export interface USTieDraw {version:1;seed:string;candidates:string[];winner:string}
export interface USTieStep {criterion:USTieReason;candidates:string[];records:Record<string,{wins:number;games:number}>;remaining:string[];extraGames?:number}
export type USTieResult=
 |{status:'resolved';winner:string;steps:USTieStep[];draw?:USTieDraw}
 |{status:'unresolved';clubs:string[];reason:'missingGames';steps:USTieStep[]};
interface Played {date:string;opponent:string;win:boolean;gameNumber:number}

function resolver(context:USTieContext){
 const byId=new Map(context.clubs.map(c=>[c.id,c])),ledger=new Map<string,Played[]>(context.clubs.map(c=>[c.id,[]]));
 if(byId.size!==context.clubs.length||!validISODate(context.secondHalfStart)||typeof context.drawSeed!=='string'||!context.drawSeed)throw new USRuleError('clubs');
 orderUSFixtures(context.scores.filter(s=>s.level==='MLB').map(s=>({...s,round:0})),Number(context.secondHalfStart.slice(0,4)),new Set(byId.keys()));
 const used=new Set<string>();
 for(const s of context.scores){
  if(s.level!=='MLB')continue;
  if(!s.id||used.has(s.id)||!validISODate(s.date)||!byId.has(s.home)||!byId.has(s.away)||s.home===s.away||!Number.isSafeInteger(s.hs)||!Number.isSafeInteger(s.as)||s.hs<0||s.as<0||s.hs===s.as)throw new USRuleError('clubs');
  used.add(s.id);
  for(const [id,opponent,win] of [[s.home,s.away,s.hs>s.as],[s.away,s.home,s.as>s.hs]] as const){
   ledger.get(id)!.push({date:s.date,opponent,win,gameNumber:s.gameNumber??1});
  }
 }
 for(const games of ledger.values())games.sort((a,b)=>a.date.localeCompare(b.date)||a.gameNumber-b.gameNumber);
 const record=(games:readonly Played[])=>({wins:games.filter(g=>g.win).length,games:games.length});
 const cmp=(a:{wins:number;games:number},b:{wins:number;games:number})=>a.wins*b.games-b.wins*a.games;
 function best(ids:readonly string[],criterion:USTieReason,get:(id:string)=>readonly Played[],steps:USTieStep[],extraGames?:number){
  const records=Object.fromEntries(ids.map(id=>[id,record(get(id))]));
  if(ids.some(id=>records[id]!.games===0))return null;
  const leader=ids.reduce((a,b)=>cmp(records[a]!,records[b]!)>=0?a:b),remaining=ids.filter(id=>cmp(records[id]!,records[leader]!)===0);
  steps.push({criterion,candidates:[...ids],records,remaining:[...remaining],...(extraGames===undefined?{}:{extraGames})});return remaining;
 }
 const sameLeague=(id:string,g:Played)=>byId.get(id)!.league===byId.get(g.opponent)!.league;
 const sameDivision=(id:string,g:Played)=>sameLeague(id,g)&&byId.get(id)!.division===byId.get(g.opponent)!.division;
 const unresolved=(clubs:readonly string[],reason:Extract<USTieResult,{status:'unresolved'}>['reason'],steps:USTieStep[]):USTieResult=>({status:'unresolved',clubs:[...clubs],reason,steps});
 const resolved=(id:string,steps:USTieStep[]):USTieResult=>({status:'resolved',winner:id,steps});
 function tied(ids:readonly string[],steps:USTieStep[]):USTieResult {
  if(ids.length===1)return resolved(ids[0]!,steps);
  const set=new Set(ids),head=(id:string)=>ledger.get(id)!.filter(g=>set.has(g.opponent));
  if(ids.some(id=>ids.some(other=>id!==other&&!ledger.get(id)!.some(g=>g.opponent===other))))return unresolved(ids,'missingGames',steps);
  if(ids.length>=3){
   const dominant=ids.find(id=>ids.every(other=>id===other||(()=>{const r=record(ledger.get(id)!.filter(g=>g.opponent===other));return r.wins*2>r.games;})()));
   if(dominant){steps.push({criterion:'allSeries',candidates:[...ids],records:Object.fromEntries(ids.map(id=>[id,record(head(id))])),remaining:[dominant]});return resolved(dominant,steps);}
  }
  const tests:[USTieReason,(id:string)=>readonly Played[]][]=[
   ['headToHead',head],
   ['division',id=>ledger.get(id)!.filter(g=>sameDivision(id,g))],
   ['league',id=>ledger.get(id)!.filter(g=>sameLeague(id,g))],
   ['afterBreak',id=>ledger.get(id)!.filter(g=>sameLeague(id,g)&&g.date>=context.secondHalfStart)],
  ];
  for(const [criterion,get] of tests){
   const remaining=best(ids,criterion,get,steps);
   if(!remaining)return unresolved(ids,'missingGames',steps);
   // A reduced multi-club tie starts the procedure again for the clubs that remain tied.
   if(remaining.length<ids.length)return tied(remaining,steps);
  }
  const after=Object.fromEntries(ids.map(id=>[id,ledger.get(id)!.filter(g=>sameLeague(id,g)&&g.date>=context.secondHalfStart)]));
  const before=Object.fromEntries(ids.map(id=>[id,ledger.get(id)!.filter(g=>sameLeague(id,g)&&g.date<context.secondHalfStart&&(ids.length===2||!set.has(g.opponent))).reverse()]));
  // In multi-club ties the additional first-half games cannot be against another tied club.
  const count=Math.min(...ids.map(id=>before[id]!.length));
  for(let n=1;n<=count;n++){
   const remaining=best(ids,'precedingGames',id=>[...after[id]!,...before[id]!.slice(0,n)],steps,n)!;
   if(remaining.length<ids.length)return tied(remaining,steps);
  }
  const candidates=[...ids].sort((a,b)=>a.localeCompare(b,'en'));
  const seed=JSON.stringify(['us-tie-draw-v1',context.drawSeed,context.secondHalfStart.slice(0,4),candidates]);
  const winner=candidates[Math.floor(rng(seed)()*candidates.length)]!;
  steps.push({criterion:'draw',candidates,records:{},remaining:[winner]});
  return {...resolved(winner,steps),status:'resolved',winner,draw:{version:1,seed,candidates,winner}};
 }
 return (ids:readonly string[]):USTieResult=>{
  if(!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!byId.has(id)))throw new USRuleError('clubs');
  if(ids.length===1)return resolved(ids[0]!,[]);
  const steps:USTieStep[]=[],leaders=best(ids,'record',id=>ledger.get(id)!,steps);
  return leaders?tied(leaders,steps):unresolved(ids,'missingGames',steps);
 };
}
/** Resolve exactly one berth; a later berth recomputes head-to-head records without its previous winner. */
export function resolveUSPlace(ids:readonly string[],context:USTieContext):USTieResult{return resolver(context)(ids);}

export type USQualification=
 |{status:'resolved';league:USLeague;seeds:string[];decisions:USTieResult[]}
 |{status:'unresolved';league:USLeague;stage:'division'|'divisionOrder'|'wildCards';decision:Extract<USTieResult,{status:'unresolved'}>;decisions:USTieResult[]};
/** Division titles must be resolved before ordering winners or selecting wild cards.
 * A single sort of all clubs in a league cannot express these three different candidate pools. */
export function qualifyUSLeague(league:USLeague,context:USTieContext):USQualification {
 validateClubs(context.clubs,context.clubs.length===30?'historical30':'expansion32');
 if(!['A','B'].includes(league))throw new USRuleError('clubs');
 const counts=new Map(context.clubs.map(c=>[c.id,0]));
 for(const s of context.scores)if(s.level==='MLB')for(const id of [s.home,s.away])counts.set(id,(counts.get(id)??0)+1);
 if([...counts.values()].some(n=>n!==US_RULES.major.games))throw new USRuleError('calendar');
 const choose=resolver(context),clubs=context.clubs.filter(c=>c.league===league),decisions:USTieResult[]=[],winners:string[]=[];
 for(const division of ['east','central','west']){
  const r=choose(clubs.filter(c=>c.division===division).map(c=>c.id));decisions.push(r);
  if(r.status==='unresolved')return {status:'unresolved',league,stage:'division',decision:r,decisions};
  winners.push(r.winner);
 }
 const seeds:string[]=[];
 for(const stage of ['divisionOrder','wildCards'] as const){
  const pool=stage==='divisionOrder'?[...winners]:clubs.filter(c=>!winners.includes(c.id)).map(c=>c.id);
  for(let n=0;n<3;n++){
   const r=choose(pool);decisions.push(r);
   if(r.status==='unresolved')return {status:'unresolved',league,stage,decision:r,decisions};
   seeds.push(r.winner);pool.splice(pool.indexOf(r.winner),1);
  }
 }
 return {status:'resolved',league,seeds,decisions};
}
