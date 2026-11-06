/** November18 filing, based only on saved contracts and observed chronology. */
import type {USGameState} from './state';
import {USRuleError} from './types';
import {keepValue} from '../../league/players';
import {usRule5Eligibility,usRule5Participants,usRule5Date,validateUSRule5Protection} from './rule5-rules';
import {createUSRule5Session,type USRule5Candidate} from './rule5-session';
import {selectedMajorContract} from './personnel';
import {refreshUSLiveMarketBudgets} from './live-market-budgets';
type Winter=Extract<USGameState,{phase:'offseason'}>;
export function usRule5ProtectionCapacity(s:Winter,club:string):number {return s.year===s.setup.foundingYear&&!s.records.expansionCompleted&&s.setup.expansion.some(c=>c.id===club)?5:40;}
export function usLiveRule5Candidate(s:Winter,id:string):USRule5Candidate {
 const p=s.personnel.players[id]!,entry=s.records.entries[id]!,club=s.personnel.contracts[id]!.clubId,year=entry.firstProfessionalYear;
 const archive=s.records.archives.find(a=>a.year===year),live=s.records.completedSeasons?.find(a=>a.year===year);
 const minorGames=archive?.minorPostseason.scores??(live?[...(live.historicalMinorPostseason?.scores??[]),...Object.values(live.minorPostseasons??{}).flatMap(p=>p?.scores??[])]:[]);
 const minorEnd=minorGames.map(g=>g.date).sort().at(-1);
 // Taking the later of all minor finishes and the player's first assigned
 // club finish. Major participation in that signing year is saved evidence.
 const firstOwnership=s.records.budget?.ownership.players[id]?.events[0]?.toClub;
 const firstMajor=!!(s.records.administration[year]?.[id]?.majorServiceDays);
 const majorFinish=firstMajor?[...(archive?.regular??live?.scores??[]),...(archive?.postseason.scores??live?.postseason.scores??[])].filter(g=>g.level==='MLB'&&(g.home===firstOwnership||g.away===firstOwnership)).map(g=>g.date).sort().at(-1):undefined;
 const end=minorEnd?[minorEnd,majorFinish??minorEnd].sort().at(-1):undefined;
 const prior=s.records.rule5History?.some(r=>r.candidates[id]?.eligible===true)??false;
 const outright=s.records.administrativeDecisions.some(d=>d.id===id&&d.kind==='unclaimedOutright')||!!s.winter?.transactions.events.some(e=>e.id===id&&e.kind==='outright');
 const events=s.records.budget?.ownership.players[id]?.events??[],lastSigned=s.personnel.contracts[id]!.signedOn;
 const priorYear=lastSigned?`${Number(lastSigned.slice(0,4))-1}${lastSigned.slice(4)}`:'';
 const resigned=!!lastSigned&&events.some(e=>e.fromClub===club&&e.toClub===null&&e.date>=priorYear&&e.date<=lastSigned)&&events.some(e=>e.toClub===club&&e.fromClub===null&&e.date===lastSigned);
 const result=usRule5Eligibility({birthday:p.birthday,firstSignedOn:entry.firstSignedOn,meeting:usRule5Date(s.year),...(end?{firstSeasonEndedOn:end}:{}),previouslyEligible:prior,outrighted:outright,sameClubResignedWithinYear:resigned,voluntarilyExposed:false});
 return {id,clubId:club,eligible:result.eligible,reason:result.reason};
}
/** All prior observed seasons are consulted. No arbitrary club ID breaks a
 * complete historical tie; that remains an explicit unresolved input. */
export function usLiveRule5Order(s:Winter,participants:string[]):string[]{
 const history=[...s.records.archives.map(a=>({year:a.year,scores:a.regular})),...(s.records.completedSeasons??[]).map(a=>({year:a.year,scores:a.scores}))].sort((a,b)=>b.year-a.year);
 const records=history.filter(a=>a.year<=s.year).map(a=>({year:a.year,rows:Object.fromEntries(participants.map(club=>{const games=a.scores.filter(g=>g.level==='MLB'&&(g.home===club||g.away===club)&&g.hs!==g.as);return [club,{games:games.length,wins:games.filter(g=>g.home===club?g.hs>g.as:g.as>g.hs).length}]}))}));
 const expansion=s.setup.expansion.map(c=>c.id),firstMajor=s.setup.foundingYear+(s.setup.entry==='immediate'?1:2);
 const compare=(a:string,b:string)=>{
  if(s.year<firstMajor&&(expansion.includes(a)||expansion.includes(b)))return (expansion.indexOf(a)<0?2:expansion.indexOf(a))-(expansion.indexOf(b)<0?2:expansion.indexOf(b));
  for(const y of records){const x=y.rows[a]!,z=y.rows[b]!;if(x.games&&z.games){const diff=x.wins*z.games-z.wins*x.games;if(diff)return diff;}}return 0;
 };
 const order=[...participants].sort(compare);if(order.some((c,i)=>i>0&&compare(order[i-1]!,c)===0))throw new USRuleError('clubs');return order;
}
export function prepareUSLiveRule5(s:Winter):void {
 if(s.date!==`${s.year}-11-18`||!s.winter||s.winter.rule5)throw new USRuleError('calendar');
 const clubs=s.clubs.map(c=>c.id),participants=usRule5Participants(clubs,s.setup.expansion.map(c=>c.id) as [string,string],s.setup.foundingYear,s.setup.entry,s.year);
 const candidates=Object.values(s.personnel.rights).flat().map(id=>usLiveRule5Candidate(s,id));
 const protections=Object.fromEntries(clubs.map(c=>[c,{major:[...s.personnel.reserve40[c]!],minor:[] as string[]}]));
 s.winter.rule5=createUSRule5Session(s.year,usLiveRule5Order(s,participants),protections,candidates);
 for(const club of clubs){
  if(!participants.includes(club)){fileUSRule5Minor(s,club,[]);continue;}
  if(club===s.userClub)continue;
  // User-approved: fill vacant40 spots by original public keepValue, never
  // create a forced DFA to protect a prospect.
  const pool=candidates.filter(c=>c.clubId===club&&c.eligible!==false&&!s.personnel.reserve40[club]!.includes(c.id)).sort((a,b)=>keepValue(s.personnel.players[b.id]!,s.year+1)-keepValue(s.personnel.players[a.id]!,s.year+1)||a.id.localeCompare(b.id,'en'));
  if(participants.includes(club))for(const c of pool){if(s.personnel.reserve40[club]!.length>=usRule5ProtectionCapacity(s,club))break;protectUSRule5Major(s,club,c.id,true);}
  const minor=pool.filter(c=>!s.personnel.reserve40[club]!.includes(c.id)).slice(0,38).map(c=>c.id);
  fileUSRule5Minor(s,club,minor);
 }
 refreshUSLiveMarketBudgets(s);
}
export function protectUSRule5Major(s:Winter,club:string,id:string,deferBudgetRefresh=false):void {
 const r=s.winter?.rule5,c=s.personnel.contracts[id],career=s.personnel.careers[id];
 if(!r||r.stage!=='protection'||s.date!==r.filedOn||r.filed.includes(club)||c?.clubId!==club||!career||s.personnel.reserve40[club]!.includes(id)||s.personnel.reserve40[club]!.length>=usRule5ProtectionCapacity(s,club))throw new USRuleError('roster');
 const selected=selectedMajorContract(c,career,s.year+1);if(c.kind==='minor')selected.contract.signedOn=s.date;
 s.personnel.contracts[id]=selected.contract;s.personnel.careers[id]=selected.career;s.personnel.reserve40[club]!.push(id);
 delete s.records.annualBook.minorTerms[id];
 r.protections[club]!.major.push(id);r.protections[club]!.minor=r.protections[club]!.minor.filter(p=>p!==id);
 if(!deferBudgetRefresh)refreshUSLiveMarketBudgets(s);
}
export function fileUSRule5Minor(s:Winter,club:string,ids:readonly string[]):void {
 const r=s.winter?.rule5;if(!r||r.stage!=='protection'||s.date!==r.filedOn||r.filed.includes(club))throw new USRuleError('calendar');
 const protection={major:[...s.personnel.reserve40[club]!],minor:[...ids]};validateUSRule5Protection(protection,s.personnel.rights[club]!);
 r.protections[club]=protection;r.filed.push(club);
}
