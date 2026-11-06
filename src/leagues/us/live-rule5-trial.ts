import type {USMarketContext} from './market-context';
import {prepareUSRule5Trials,observeUSRule5TrialDay} from './rule5-trial';
import {usWinterMajorWindow} from './live-roster-context';
import {addCalendarDays} from './calendar';
/** Observe only the interval held by this snapshot, before its next transaction. */
export function observeUSWinterRule5TrialBefore(s:USMarketContext,date:string):void {
 const w=s.winter!;if(s.playing||date<s.date)return;
 const year=s.year+1,opening=usWinterMajorWindow(s,year).majorOpening;
 const picks=[...(s.records.rule5History??[]).flatMap(r=>r.picks),...(w.rule5?.picks??[])];
 prepareUSRule5Trials(w.transactions,picks,opening,s.date);
 const pending=Object.values(w.transactions.rule5Trials??{}).filter(r=>r.days.length<15&&r.majorOpening===opening);
 if(!pending.length)return;
 for(let day=[s.date,addCalendarDays(opening,-33)].sort().at(-1)!;day<date&&day<opening;day=addCalendarDays(day,1)){
  const attending=new Map<string,string>();
  for(const r of pending){const id=r.playerId,c=s.personnel.contracts[id],p=s.personnel.players[id];
   if(c&&p&&w.organizations[c.clubId]?.MLB.includes(id)&&!w.transactions.designated[id]&&!p.injuries?.some(i=>i.date<=day&&addCalendarDays(i.date,i.days)>=day))attending.set(id,c.clubId);
  }
  observeUSRule5TrialDay(w.transactions,day,attending);
 }
}
