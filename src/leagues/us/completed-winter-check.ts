import type {USCompletedWinter} from './live-season-opening';
import {validISODate} from './calendar';
import {validateUSOpeningRecord} from './opening-roster-session';
import {validateUSFAMarket} from './free-agency';
import {validateUSMinorFAMarket} from './minor-free-agency';
import {validateUSOffseasonCash} from './offseason-session';
import {USRuleError} from './types';
export function validateUSCompletedWinters(rows:readonly USCompletedWinter[],clubIds:readonly string[],playerIds:ReadonlySet<string>,year:number,through:string):void {
 if(!Array.isArray(rows)||new Set(rows.map(r=>r.completedYear)).size!==rows.length)throw new USRuleError('calendar');
 for(const [i,r] of (rows as readonly USCompletedWinter[]).entries()){
  const o=r.session;
  if(!Number.isSafeInteger(r.completedYear)||r.completedYear>=year||!validISODate(r.closedOn)||r.closedOn>through||Number(r.closedOn.slice(0,4))!==r.completedYear+1||i>0&&rows[i-1]!.closedOn>=r.closedOn||!o||o.version!==1||o.completedYear!==r.completedYear||o.stage!=='complete'||!o.market?.closed||!o.minorMarket?.closed||o.pendingMinorFreeAgents.length||r.opening?.stage!=='ready'||r.opening.year!==r.completedYear+1)throw new USRuleError('contract');
  validateUSFAMarket(o.market);validateUSMinorFAMarket(o.minorMarket);validateUSOffseasonCash(o);
  if(r.dailyMarketAtOpening){const d=r.dailyMarketAtOpening;if(d.stage!=='freeAgency'||d.completedYear!==r.completedYear||!d.market?.continuation||!d.minorMarket?.continuation||d.market.closed||d.minorMarket.closed||d.market.continuation.lastRoundOn>r.closedOn||d.minorMarket.continuation.lastRoundOn>r.closedOn)throw new USRuleError('contract');validateUSFAMarket(d.market);validateUSMinorFAMarket(d.minorMarket);validateUSOffseasonCash(d);}
  validateUSOpeningRecord(r.opening,clubIds,playerIds,r.closedOn);
  if(!Array.isArray(r.events)||!r.events.some(e=>e.kind==='yearSettlement')||r.events.some((e,j)=>!validISODate(e.date)||e.date>r.closedOn||j>0&&e.date<r.events[j-1]!.date||!['qoOpening','marketOpening','marketRound','qoResponse','reserveList','recruitment','yearSettlement'].includes(e.kind)))throw new USRuleError('calendar');
 }
}
