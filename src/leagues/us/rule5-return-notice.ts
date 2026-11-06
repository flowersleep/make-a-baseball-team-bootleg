/** MLR5(g)(1)-(2) return-notice sequencing. This module records actual notices
 * and choices; it neither selects a CPU policy nor moves a player or cash. */
import type {USRule5Pick} from './rule5-session';
import {validateUSRosterTransactionBook,type USRosterTransactionBook} from './roster-transactions';
import {validISODate} from './calendar';
import {USRuleError} from './types';
export interface USRule5ReturnNotice {
 version:1;id:string;playerId:string;selectedOn:string;fromClub:string;originalClub:string;
 waiverId:string;trial:{completedOn:string;receiptId:string};
 openedAt:string;noticeReceiptId:string;returnPriceUSD:number;
 playerRightsRequireResponse:boolean;
 playerResponse?:{consentId:string;decision:'accept'|'refuse'|'electFreeAgency';respondedAt:string;clubNotifiedAt:string;notificationReceiptId:string};
 clubResponse?:{decision:'accept'|'reject';at:string;basis:'user'|'cpu'|'deadline';receiptId:string};
}
const instant=(v:string)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
const nextDayInstant=(v:string)=>new Date(Date.parse(v)+86400000).toISOString();
/** A player's election right defers the club's 24-hour clock until the original
 * club is actually notified of that player's response. Silence by the player
 * is never substituted for consent or a free-agency election. */
export function usRule5ReturnDeadline(n:USRule5ReturnNotice):string|null {
 const starts=n.playerRightsRequireResponse?n.playerResponse?.clubNotifiedAt:n.openedAt;
 if(!starts)return null;if(!instant(starts))throw new USRuleError('calendar');return nextDayInstant(starts);
}
export function validateUSRule5ReturnNotice(n:USRule5ReturnNotice):void {
 if(!n||n.version!==1||!n.id||!n.playerId||!validISODate(n.selectedOn)||!n.fromClub||!n.originalClub||n.fromClub===n.originalClub||!n.waiverId||!n.trial?.receiptId||!validISODate(n.trial.completedOn)||Number(n.trial.completedOn.slice(0,4))<=Number(n.selectedOn.slice(0,4))||!instant(n.openedAt)||n.trial.completedOn>n.openedAt.slice(0,10)||!n.noticeReceiptId||n.returnPriceUSD!==50000||typeof n.playerRightsRequireResponse!=='boolean')throw new USRuleError('contract');
 const p=n.playerResponse;
 if(p&&(!n.playerRightsRequireResponse||!p.consentId||!['accept','refuse','electFreeAgency'].includes(p.decision)||!instant(p.respondedAt)||!instant(p.clubNotifiedAt)||Date.parse(p.clubNotifiedAt)<Date.parse(p.respondedAt)||Date.parse(p.clubNotifiedAt)<Date.parse(n.openedAt)||!p.notificationReceiptId))throw new USRuleError('contract');
 const c=n.clubResponse,deadline=usRule5ReturnDeadline(n);
 if(c){
  const starts=p?.clubNotifiedAt??n.openedAt;
  if(!deadline||!['accept','reject'].includes(c.decision)||!['user','cpu','deadline'].includes(c.basis)||!instant(c.at)||Date.parse(c.at)<Date.parse(starts)||!c.receiptId||c.basis==='deadline'&&(c.decision!=='reject'||Date.parse(c.at)<Date.parse(deadline))||c.basis!=='deadline'&&Date.parse(c.at)>Date.parse(deadline))throw new USRuleError('contract');
 }
}
/** Trial completion must come from an actual observed spring/season ledger.
 * No trial is inferred from the time elapsed since the December selection. */
export function openUSRule5ReturnNotice(input:{id:string;pick:USRule5Pick;currentClub:string;transactions:USRosterTransactionBook;waiverId:string;trial:{completedOn:string;receiptId:string};openedAt:string;noticeReceiptId:string;playerRightsRequireResponse:boolean}):USRule5ReturnNotice {
 validateUSRosterTransactionBook(input.transactions);
 const w=input.transactions.waivers[input.waiverId],p=input.pick;
 if(p.phase!=='major'||p.feeUSD!==100000||!w||w.kind!=='outright'||w.playerId!==p.id||w.clubId!==input.currentClub||!w.resolved||w.resolved.winner!==null||!instant(input.openedAt)||Date.parse(input.openedAt)<Date.parse(w.claimsCloseAt)||input.openedAt.slice(0,10)<w.resolved.date||input.openedAt.slice(0,10)>w.validThrough)throw new USRuleError('contract');
 const n:USRule5ReturnNotice={version:1,id:input.id,playerId:p.id,selectedOn:p.date,fromClub:input.currentClub,originalClub:p.fromClub,waiverId:w.id,trial:{...input.trial},openedAt:input.openedAt,noticeReceiptId:input.noticeReceiptId,returnPriceUSD:p.feeUSD/2,playerRightsRequireResponse:input.playerRightsRequireResponse};
 validateUSRule5ReturnNotice(n);return n;
}
export function attachUSRule5PlayerResponse(n:USRule5ReturnNotice,transactions:USRosterTransactionBook,consentId:string,clubNotifiedAt:string,notificationReceiptId:string):USRule5ReturnNotice {
 validateUSRule5ReturnNotice(n);validateUSRosterTransactionBook(transactions);const c=transactions.consents[consentId];
 if(!n.playerRightsRequireResponse||n.playerResponse||n.clubResponse||!c||c.playerId!==n.playerId||c.clubId!==n.fromClub||c.kind!=='outright'||Date.parse(c.noticeAt)<Date.parse(n.openedAt))throw new USRuleError('contract');
 const next={...n,playerResponse:{consentId,decision:c.decision,respondedAt:c.respondedAt,clubNotifiedAt,notificationReceiptId}};validateUSRule5ReturnNotice(next);return next;
}
export function answerUSRule5Return(n:USRule5ReturnNotice,response:NonNullable<USRule5ReturnNotice['clubResponse']>):USRule5ReturnNotice {
 validateUSRule5ReturnNotice(n);if(n.clubResponse)throw new USRuleError('contract');
 const next={...n,clubResponse:{...response}};validateUSRule5ReturnNotice(next);return next;
}
export function usRule5ReturnClearance(n:USRule5ReturnNotice):'waitingPlayer'|'waitingClub'|'accepted'|'declined'|'playerRefused'|'playerElectedFreeAgency' {
 validateUSRule5ReturnNotice(n);
 if(n.playerRightsRequireResponse&&!n.playerResponse)return 'waitingPlayer';
 if(n.playerResponse?.decision==='refuse')return 'playerRefused';
 if(n.playerResponse?.decision==='electFreeAgency')return 'playerElectedFreeAgency';
 if(!n.clubResponse)return 'waitingClub';
 return n.clubResponse.decision==='accept'?'accepted':'declined';
}
