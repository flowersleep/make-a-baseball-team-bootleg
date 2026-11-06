/** Necessary room for the existing historical assignment algorithm: a five-arm
 * rotation and nine hitters per affiliate, plus MLB's 13-pitcher cap and two catchers.
 * This is not an extra roster target or permission to release an incumbent. */
import type {Player} from '../../model/types';
import {isPitcher} from '../../league/players';
import type {USPersonnel} from './personnel';
import {USRuleError} from './types';
/** Budget-A can outright an incumbent while keeping his contract. Reconcile the
 * retained opening squad before selecting its contracts; never create a 41st slot. */
export function reconcileUSHistoricalReserve(reserve:readonly string[],active:readonly string[],leastValuableFirst:(a:string,b:string)=>number):{reserve:string[];outrighted:string[]} {
 if(active.length!==26||new Set(active).size!==26||reserve.length>40||new Set(reserve).size!==reserve.length)throw new USRuleError('roster');
 const next=[...reserve],outrighted:string[]=[];
 for(const id of active)if(!next.includes(id)){
  if(next.length===40){const out=next.filter(id=>!active.includes(id)).sort(leastValuableFirst)[0];if(!out)throw new USRuleError('roster');next.splice(next.indexOf(out),1);outrighted.push(out)}
  next.push(id);
 }
 return {reserve:next,outrighted};
}
export interface USHistoricalRoleCounts {total:number;pitchers:number;hitters:number;catchers:number}
/** Fill genuine vacancies only. A public-value replacement must not consume
 * the last catcher needed by one of the five affiliates. */
export function fillUSHistoricalMajorVacancies(fixed:readonly string[],candidates:readonly string[],players:Record<string,Player>,owned:readonly string[]):string[]{
 const result=[...fixed];
 while(result.length<26){
  const pitchers=result.filter(id=>isPitcher(players[id]!)).length;
  const catchers=result.filter(id=>!isPitcher(players[id]!)&&players[id]!.position==='C').length;
  const available=owned.filter(id=>!result.includes(id)),remainingCatchers=available.filter(id=>!isPitcher(players[id]!)&&players[id]!.position==='C').length;
  const viable=candidates.filter(id=>!result.includes(id)&&owned.includes(id)&&(!isPitcher(players[id]!)||pitchers<13)&&!(players[id]!.position==='C'&&remainingCatchers<=5));
  const catcher=catchers<2?viable.find(id=>players[id]!.position==='C'):undefined;
  const next=catcher??viable.find(id=>isPitcher(players[id]!)===(pitchers<13))??viable[0];
  if(!next)throw new USRuleError('roster');result.push(next);
 }
 return result;
}
export function countUSHistoricalRoles(players:readonly Player[]):USHistoricalRoleCounts {
 const pitchers=players.filter(isPitcher).length;
 return {total:players.length,pitchers,hitters:players.length-pitchers,catchers:players.filter(p=>!isPitcher(p)&&p.position==='C').length};
}
export function canCompleteUSHistoricalRoles(n:USHistoricalRoleCounts):boolean {
 const room=175-n.total,needPitchers=Math.max(0,30-n.pitchers),needHitters=Math.max(0,58-n.hitters),needCatchers=Math.max(0,7-n.catchers);
 return room>=0&&needPitchers+Math.max(needHitters,needCatchers)<=room;
}
/** Rebuilt per market round; includes signings already accepted in that batch. */
export function historicalUSSigningCapacity(s:Pick<USPersonnel,'rights'|'players'>) {
 const counts=Object.fromEntries(Object.entries(s.rights).map(([club,ids])=>[club,countUSHistoricalRoles(ids.map(id=>s.players[id]!))]));
 const withPlayer=(club:string,id:string)=>{const p=s.players[id]!,pitcher=isPitcher(p),n=counts[club]!;return {total:n.total+1,pitchers:n.pitchers+Number(pitcher),hitters:n.hitters+Number(!pitcher),catchers:n.catchers+Number(!pitcher&&p.position==='C')}};
 return {fits:(club:string,id:string)=>canCompleteUSHistoricalRoles(withPlayer(club,id)),accept:(club:string,id:string)=>{counts[club]=withPlayer(club,id)}};
}
