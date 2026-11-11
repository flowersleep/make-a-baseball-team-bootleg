import {k} from '../i18n';
import {rng} from '../draftroom';
import {clubContentEnabled} from '../content/flags';
import {answer,winterOffers,type Offer} from '../content/front/offers';
import {clubStanding,setStanding} from './club-standing';
import {moveBlocked} from './clubmove';
import {takeOverExistingClub} from './club-takeover';
import type {LeagueState} from './state';

export interface ClubJobOffer extends Offer {answer?:'accept'|'decline'|'leak'|'expired'}
export interface ClubJobBook {year:number;from:string;offers:ClubJobOffer[];accepted?:string}
export function jobsBlocked(s:LeagueState):boolean{
 const u=s.user;
 return !clubContentEnabled()||!u||!!moveBlocked(s)||s.year<u.firstTeamYear||s.twelve?.founded===s.year;
}
/** Offers never interrupt another decision. The original season close has already finished. */
export function planWinterJobs(s:LeagueState):void{
 if(!clubContentEnabled()||!s.user||s.phase!=='offseason'||s.user.jobOffers?.year===s.year)return;
 const u=s.user,last=s.history.find(row=>row.year===s.year);
 if(!last||jobsBlocked(s))return;
 const since=u.managementSince??u.firstTeamYear,history=s.history.filter(row=>row.year>=Math.max(s.year-4,since)&&row.year<=s.year);
 const clubs=last.table.filter(row=>row.teamId!==u.teamId).flatMap(row=>{
  const report=s.clubs?.[row.teamId]?.reports.find(r=>r.year===s.year);
  const poor=row.rank>last.table.length*.6,loss=report?Math.max(0,-report.operating):0;
  if(!poor&&!loss)return [];
  const resultNeed=(row.rank-1)/Math.max(1,last.table.length-1),moneyNeed=report?Math.min(1,loss/Math.max(1,Object.values(report.revenue).reduce((a,b)=>a+b,0))):0;
  return [{id:row.teamId,need:Math.max(resultNeed,moneyNeed)}];
 });
 const offers=winterOffers({standing:clubStanding(s),tenure:s.year-since+1,titles:history.filter(h=>h.champion===u.teamId).length,
  postseasons:history.filter(h=>h.series.some(series=>series.high===u.teamId||series.low===u.teamId)).length,clubs},rng(`${s.seed}|club-content:offers:${u.teamId}:${s.year}`));
 u.jobOffers={year:s.year,from:u.teamId,offers};
}
/** Finish the current club's winter on its existing calendar, then join the destination before opening. */
export function answerJobOffer(s:LeagueState,club:string,choice:'accept'|'decline'|'leak'):void{
 const u=s.user,book=u?.jobOffers,row=book?.offers.find(row=>row.club===club);
 if(!u||!book||book.year!==s.year||s.phase!=='offseason'||jobsBlocked(s)||row?.answer||!row||book.accepted)throw Error(k('port.content.jobs.unavailable'));
 if(choice==='accept'){
  book.accepted=club;
  for(const other of book.offers)other.answer=other===row?'accept':'expired';
 }else{row.answer=choice;setStanding(s,answer(clubStanding(s),choice));}
 const target=s.teams.find(t=>t.id===club)!;
 (u.log??=[]).push({year:s.year,text:k(`port.content.jobs.log.${choice}`,{club:target.name,year:s.year+1})});
}
/** Called once after all winter decisions, before works, books and the next season open. */
export function completeJobTransfer(s:LeagueState):void{
 const u=s.user,book=u?.jobOffers;
 if(!clubContentEnabled()||!u||!book?.accepted||book.from!==u.teamId||book.year+1!==s.year)return;
 takeOverExistingClub(s,book.accepted,s.year);
}
export function validJobBook(value:unknown,teams:readonly {id:string}[]):boolean{
 if(value===undefined)return true;const b=value as ClubJobBook;
 if(!b||!Number.isInteger(b.year)||b.year<1800||b.year>9999||!teams.some(t=>t.id===b.from)||!Array.isArray(b.offers)||b.offers.length>2)return false;
 const ids=new Set<string>();
 if(!b.offers.every(o=>{if(!o||ids.has(o.club)||o.club===b.from||!teams.some(t=>t.id===o.club)||![3,4].includes(o.years)||!Number.isFinite(o.raise)||o.raise<1||o.raise>2||!['results','network','fans'].includes(o.why)||o.answer!==undefined&&!['accept','decline','leak','expired'].includes(o.answer))return false;ids.add(o.club);return true;}))return false;
 return b.accepted===undefined||b.offers.some(o=>o.club===b.accepted&&o.answer==='accept');
}
