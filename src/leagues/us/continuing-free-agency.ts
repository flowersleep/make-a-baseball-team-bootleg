/** FA-D begins from actual unsigned winter talks, preserving prices, interest,
 * loyalty and elapsed market history. Expired bids are not resubmitted for a user. */
import type {USPersonnel} from './personnel';
import {validateUSFAMarket,usFADate,type USFAMarket} from './free-agency';
import {validateUSMinorFAMarket,usMinorFADate,type USMinorFAMarket} from './minor-free-agency';
import type {USOffseasonSession} from './offseason-session';
import {validateUSOffseasonCash} from './offseason-session';
import {addCalendarDays,validISODate} from './calendar';
import {USRuleError} from './types';
import {FA} from '../../league/tuning';
function reopen<M extends USFAMarket|USMinorFAMarket>(personnel:USPersonnel,market:M,completedOn:string):M {
 const last='calendars'in market?usMinorFADate(market):usFADate(market);
 if(!market.closed||market.continuation||market.round!==FA.rounds.length||!validISODate(completedOn)||completedOn<last||market.pendingRoster?.length||'pendingCompensation'in market&&market.pendingCompensation?.length)throw new USRuleError('contract');
 const next=structuredClone(market),openedOn=addCalendarDays(completedOn,1),reopened:string[]=[];
 for(const id of next.order){
  const t=next.talks[id]!,p=personnel.players[id];
  if(!t.unsigned||!p||p.status!=='freeAgent'||p.teamId!==null||personnel.contracts[id])continue;
  reopened.push(id);delete t.unsigned;delete t.decideOn;t.offers={};
 }
 next.closed=false;next.continuation={policy:'FA-D',openedOn,lastRoundOn:completedOn,reopened};
 delete next.notBefore;return next;
}
export function continueUSMajorFreeAgency(personnel:USPersonnel,market:USFAMarket,completedOn:string):USFAMarket {
 validateUSFAMarket(market);const next=reopen(personnel,market,completedOn);validateUSFAMarket(next);return next;
}
export function continueUSMinorFreeAgency(personnel:USPersonnel,market:USMinorFAMarket,completedOn:string):USMinorFAMarket {
 validateUSMinorFAMarket(market);const next=reopen(personnel,market,completedOn);validateUSMinorFAMarket(next);return next;
}
export function continueUSOffseasonFreeAgency(personnel:USPersonnel,session:USOffseasonSession,completedOn:string):USOffseasonSession {
 if(session.stage!=='complete'||!session.market||!session.minorMarket)throw new USRuleError('contract');
 const next=structuredClone(session);next.market=continueUSMajorFreeAgency(personnel,session.market,completedOn);next.minorMarket=continueUSMinorFreeAgency(personnel,session.minorMarket,completedOn);next.stage='freeAgency';
 next.pendingMinorFreeAgents=next.minorMarket.order.filter(id=>!next.minorMarket!.talks[id]!.signed&&!next.minorMarket!.talks[id]!.unsigned);
 validateUSOffseasonCash(next);return next;
}
