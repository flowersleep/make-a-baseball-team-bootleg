import {clubContentEnabled} from '../content/flags';
import {DEADLINE} from '../content/systems/systems';
import {rng} from '../draftroom';
import {rules} from '../rules/profile';
import {today} from './entry';
import {aiOffers} from './offers';
import {aiDeadlineDeals} from './trade';
import {withClubMarketDate} from './club-market-clock';
import type {LeagueState} from './state';
export interface ClubDeadline {date:string;round:number;clock:number}
const day=(d:string)=>Date.parse(d+'T12:00:00Z')/86400000;
export function deadlineDate(s:LeagueState,date=today(s)):boolean{
 if(!clubContentEnabled()||!s.user||s.phase!=='regular'||s.year<s.user.firstTeamYear)return false;
 const left=day(`${s.year}-${rules().trade.deadline}`)-day(date);return left>=0&&left<DEADLINE.days;
}
export function prepareDeadline(s:LeagueState,date=today(s)):void{
 if(!deadlineDate(s,date)||s.pending)return;
 if(s.user!.deadline?.date===date)return;
 const clock=Math.round((day(date)-day(`${s.year}-${rules().trade.deadline}`)+DEADLINE.days-1)*DEADLINE.roundsPerDay);
 s.user!.deadline={date,round:0,clock};advanceDeadline(s);
}
/** Four optional market rounds on the same date; ordinary day advance finishes the others quietly. */
export function advanceDeadline(s:LeagueState):void{
 const u=s.user,b=u?.deadline;
 if(!clubContentEnabled()||!u||!b||!deadlineDate(s,b.date)||b.date!==today(s)||s.pending||b.round>=DEADLINE.roundsPerDay)return;
 b.round++;b.clock++;
 u.tradeOffers=(u.tradeOffers??[]).filter(o=>o.deadlineRound===undefined||b.clock<o.deadlineRound+DEADLINE.ttl);
 const before=new Set(u.tradeOffers.map(o=>o.id)),key=`${s.seed}|club-content:deadline:${u.teamId}:${b.date}:${b.round}`;
 aiDeadlineDeals(s,rng(key+':trades'));aiOffers(s,b.date,rng(key+':offers'));
 for(const offer of u.tradeOffers)if(!before.has(offer.id)){offer.id=`deadline-${b.date}-${b.round}-${offer.id}`;offer.deadlineRound=b.clock;offer.expires=`${s.year}-${rules().trade.deadline}`;}
}
export function finishDeadline(s:LeagueState,date=today(s)):void{
 if(!deadlineDate(s,date))return;
 withClubMarketDate(s,date,()=>{prepareDeadline(s,date);
  while(s.user?.deadline?.date===date&&s.user.deadline.round<DEADLINE.roundsPerDay&&!s.pending){const old=s.user.deadline.round;advanceDeadline(s);if(s.user.deadline.round===old)break;}
 });
}
/** The legacy KBO calendar skips rest days. Process only missing deadline dates before the next game. */
export function skippedDeadlineDates(s:LeagueState,next:string):void{
 if(!clubContentEnabled()||s.profileCalendar||!s.user||s.phase!=='regular')return;
 const end=`${s.year}-${rules().trade.deadline}`,last=s.user.deadline?.date??s.scores.at(-1)?.date??`${s.year}-01-01`;
 for(let n=DEADLINE.days-1;n>=0;n--){const date=new Date((day(end)-n)*86400000).toISOString().slice(0,10);if(date>last&&date<next)finishDeadline(s,date);}
}
/** Expose the next day's first round only after today's games and obligations have closed. */
export function prepareUpcomingDeadline(s:LeagueState):void{
 if(!clubContentEnabled()||!s.user||s.phase!=='regular')return;
 const date=today(s),closed=s.profileCalendar?.closedThrough??s.scores.at(-1)?.date;
 if(closed&&day(date)===day(closed)+1&&deadlineDate(s,date))withClubMarketDate(s,date,()=>prepareDeadline(s,date));
}
/** Optional UI advance may only use the next date whose prior obligations are closed. */
export function deadlineCanOpen(s:LeagueState):boolean{
 if(!deadlineDate(s)||s.pending)return false;
 const date=today(s),closed=s.profileCalendar?.closedThrough??s.scores.at(-1)?.date;
 return s.user?.deadline?.date===date||!!closed&&day(date)===day(closed)+1;
}
export function requestDeadlineRound(s:LeagueState):void{
 if(!deadlineCanOpen(s))return;
 if(s.user?.deadline?.date===today(s))advanceDeadline(s);else prepareDeadline(s);
}
export function validDeadline(value:unknown):boolean{
 if(value===undefined)return true;const d=value as ClubDeadline;
 return !!d&&/^\d{4}-\d{2}-\d{2}$/.test(d.date)&&Number.isInteger(d.round)&&d.round>=0&&d.round<=4&&Number.isInteger(d.clock)&&d.clock>=0&&d.clock<=12;
}
