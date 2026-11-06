import {expect,it} from 'vitest';
import {emptyUSRosterTransactionBook,recordUSAssignmentConsent} from '../src/leagues/us/roster-transactions';
import {openUSRule5ReturnNotice,attachUSRule5PlayerResponse,answerUSRule5Return,usRule5ReturnDeadline,usRule5ReturnClearance,validateUSRule5ReturnNotice} from '../src/leagues/us/rule5-return-notice';
import type {USRule5Pick} from '../src/leagues/us/rule5-session';
const pick:USRule5Pick={id:'p',fromClub:'original',toClub:'selector',phase:'major',round:1,feeUSD:100000,date:'2026-12-09'};
function facts(rights=false){
 const transactions=emptyUSRosterTransactionBook();transactions.waivers.w={id:'w',playerId:'p',clubId:'selector',kind:'outright',requestedAt:'2027-03-12T17:00:00Z',claimsCloseAt:'2027-03-14T17:00:00Z',validThrough:'2027-03-21',noticeReceiptId:'waiver-notice',priorityReceiptId:'standings',priority:['original'],responses:{original:{decision:'pass',at:'2027-03-14T17:00:00Z',receiptId:'original-pass'}},resolved:{date:'2027-03-14',winner:null,receiptId:'unclaimed'}};
 return {id:'return-p',pick,currentClub:'selector',transactions,waiverId:'w',trial:{completedOn:'2027-03-13',receiptId:'observed-15-day-trial'},openedAt:'2027-03-14T17:00:00Z',noticeReceiptId:'return-notice',playerRightsRequireResponse:rights};
}
it('opens the original club clock only after actual unclaimed outright waivers and evidenced trial',()=>{
 const f=facts(),before=JSON.stringify(f),n=openUSRule5ReturnNotice(f);
 expect(n.returnPriceUSD).toBe(50000);expect(usRule5ReturnDeadline(n)).toBe('2027-03-15T17:00:00.000Z');expect(usRule5ReturnClearance(n)).toBe('waitingClub');expect(JSON.stringify(f)).toBe(before);
 const accepted=answerUSRule5Return(n,{decision:'accept',at:'2027-03-15T17:00:00Z',basis:'user',receiptId:'explicit-acceptance'});
 expect(usRule5ReturnClearance(accepted)).toBe('accepted');validateUSRule5ReturnNotice(JSON.parse(JSON.stringify(accepted)));expect(n.clubResponse).toBeUndefined();
 expect(()=>answerUSRule5Return(n,{decision:'accept',at:'2027-03-15T17:00:01Z',basis:'cpu',receiptId:'late'})).toThrow();
 expect(()=>answerUSRule5Return(accepted,{decision:'reject',at:'2027-03-15T17:00:00Z',basis:'user',receiptId:'duplicate'})).toThrow();
});
it('defers the full24-hour club clock until notification of a rights-holding player response',()=>{
 const f=facts(true),n=openUSRule5ReturnNotice(f);expect(usRule5ReturnDeadline(n)).toBeNull();expect(usRule5ReturnClearance(n)).toBe('waitingPlayer');
 expect(()=>answerUSRule5Return(n,{decision:'accept',at:'2027-03-14T17:00:00Z',basis:'cpu',receiptId:'premature'})).toThrow();
 const book=recordUSAssignmentConsent(f.transactions,{id:'consent',playerId:'p',clubId:'selector',kind:'outright',level:'AAA',noticeAt:n.openedAt,respondedAt:'2027-03-15T17:00:00Z',decision:'accept',forfeitsTerminationPay:false});
 const notified=attachUSRule5PlayerResponse(n,book,'consent','2027-03-15T18:00:00Z','club-notified');expect(usRule5ReturnDeadline(notified)).toBe('2027-03-16T18:00:00.000Z');expect(usRule5ReturnClearance(notified)).toBe('waitingClub');
 expect(()=>answerUSRule5Return(notified,{decision:'reject',at:'2027-03-16T17:59:59Z',basis:'deadline',receiptId:'too-early'})).toThrow();
 expect(usRule5ReturnClearance(answerUSRule5Return(notified,{decision:'reject',at:'2027-03-16T18:00:00Z',basis:'deadline',receiptId:'no-response'}))).toBe('declined');
});
it('keeps a player refusal or FA election distinct from a club acceptance and a completed transfer',()=>{
 for(const decision of ['refuse','electFreeAgency'] as const){
  const f=facts(true),n=openUSRule5ReturnNotice(f),book=recordUSAssignmentConsent(f.transactions,{id:'consent',playerId:'p',clubId:'selector',kind:'outright',level:'AAA',noticeAt:n.openedAt,respondedAt:'2027-03-15T17:00:00Z',decision,forfeitsTerminationPay:decision==='electFreeAgency',...(decision==='electFreeAgency'?{associationConfirmation:'recorded-confirmation'}:{})});
  const notified=attachUSRule5PlayerResponse(n,book,'consent','2027-03-15T18:00:00Z','notification');
  const accepted=answerUSRule5Return(notified,{decision:'accept',at:'2027-03-16T17:00:00Z',basis:'user',receiptId:'original-club'});
  expect(usRule5ReturnClearance(accepted)).toBe(decision==='refuse'?'playerRefused':'playerElectedFreeAgency');expect('transferReceiptId'in accepted).toBe(false);
 }
});
it('rejects claimed, unresolved or expired waivers and missing trial evidence',()=>{
 const f=facts();expect(()=>openUSRule5ReturnNotice({...f,trial:{completedOn:'2027-03-13',receiptId:''}})).toThrow();
 const pending=structuredClone(f);delete pending.transactions.waivers.w!.resolved;expect(()=>openUSRule5ReturnNotice(pending)).toThrow();
 const claimed=structuredClone(f);claimed.transactions.waivers.w!.responses.original!.decision='claim';claimed.transactions.waivers.w!.resolved!.winner='original';expect(()=>openUSRule5ReturnNotice(claimed)).toThrow();
 expect(()=>openUSRule5ReturnNotice({...f,openedAt:'2027-03-22T00:00:00Z'})).toThrow();
});
