/** MLR8(c): current/previous regular W-L percentages, then earlier seasons.
 * Expansion policy adopted2026-10-29: user, CPU, incumbents until day30 ends.
 * A complete historical tie is returned for adjudication, never broken by ID. */
import {addCalendarDays,validISODate} from './calendar';
import {USRuleError} from './types';
export interface USWaiverRecord {year:number;wins:number;losses:number}
export function usWaiverPriority(input:{clubs:readonly string[];waivingClub:string;claimsCloseOn:string;majorOpening:string;majorClosing:string;firstExpansionMajorOpening:string;expansion:[string,string];records:Record<string,USWaiverRecord[]>;previousClaimsThisSpring:readonly string[]}){
 const {clubs,waivingClub,claimsCloseOn:date,majorOpening:opening,majorClosing:closing,expansion,records}=input;
 if(new Set(clubs).size!==clubs.length||!clubs.includes(waivingClub)||expansion[0]===expansion[1]||expansion.some(c=>!clubs.includes(c))||![date,opening,closing,input.firstExpansionMajorOpening].every(validISODate)||opening>closing||new Set(input.previousClaimsThisSpring).size!==input.previousClaimsThisSpring.length||input.previousClaimsThisSpring.some(c=>!clubs.includes(c)))throw new USRuleError('clubs');
 for(const club of clubs){const rows=records[club];if(!rows||new Set(rows.map(r=>r.year)).size!==rows.length||rows.some(r=>![r.year,r.wins,r.losses].every(Number.isSafeInteger)||r.wins<0||r.losses<0))throw new USRuleError('clubs')}
 const year=Number(date.slice(0,4)),useYear=date<addCalendarDays(opening,30)?year-1:year;
 // Winter in January uses the last completed season too. Later winter uses
 // that calendar year's completed regular season, never the postseason result.
 const special=date<addCalendarDays(input.firstExpansionMajorOpening,30),prior=new Set(input.previousClaimsThisSpring);
 const keys=clubs.filter(c=>c!==waivingClub);
 const compare=(a:string,b:string)=>{
  if(prior.has(a)!==prior.has(b))return Number(prior.has(a))-Number(prior.has(b));
  if(special&&(expansion.includes(a)||expansion.includes(b))){const ai=expansion.indexOf(a),bi=expansion.indexOf(b);return (ai<0?2:ai)-(bi<0?2:bi)}
  const aa=new Map(records[a]!.map(r=>[r.year,r])),bb=new Map(records[b]!.map(r=>[r.year,r]));
  const years=[...new Set([...aa.keys(),...bb.keys()])].filter(y=>y<=useYear).sort((a,b)=>b-a);
  for(const y of years){const x=aa.get(y),z=bb.get(y);if(!x||!z||x.wins+x.losses===0||z.wins+z.losses===0)continue;
   const diff=x.wins*(z.wins+z.losses)-z.wins*(x.wins+x.losses);if(diff)return diff;
  }return 0;
 };
 const order=[...keys].sort(compare),unresolved:string[][]=[];
 for(let i=0;i<order.length;){let end=i+1;while(end<order.length&&compare(order[i]!,order[end]!)===0)end++;if(end-i>1)unresolved.push(order.slice(i,end));i=end}
 return {order,unresolved,recordYear:useYear,basis:'MLR8+expansion-user-first' as const,expansionPriority:special};
}
