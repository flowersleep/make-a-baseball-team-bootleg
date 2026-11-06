import {expect,it} from 'vitest';
import {emptyUSRosterTransactionBook,recordUSAssignmentConsent,validateUSRosterTransactionBook} from '../src/leagues/us/roster-transactions';
import {fileUSRule5ReturnNotice,recordUSRule5ReturnPlayerResponse,recordUSRule5ReturnClubResponse} from '../src/leagues/us/rule5-return-book';
import {usSavedRule5Restriction,usSavedRule5ReturnNotice,validateUSSavedRule5Returns} from '../src/leagues/us/rule5-restrictions';
import type {USRule5Pick} from '../src/leagues/us/rule5-session';
import type {USGameState} from '../src/leagues/us/state';
const pick:USRule5Pick={id:'p',fromClub:'original',toClub:'selector',phase:'major',round:1,feeUSD:100000,date:'2026-12-09'};
function fixture(rights=false){
 const book=emptyUSRosterTransactionBook();
 book.waivers.w={id:'w',playerId:'p',clubId:'selector',kind:'outright',requestedAt:'2027-03-12T17:00:00Z',claimsCloseAt:'2027-03-14T17:00:00Z',validThrough:'2027-03-21',noticeReceiptId:'waiver-notice',priorityReceiptId:'standings',priority:['original'],responses:{original:{decision:'pass',at:'2027-03-14T17:00:00Z',receiptId:'pass'}},resolved:{date:'2027-03-14',winner:null,receiptId:'unclaimed'}};
 const input={id:'return-p',pick,currentClub:'selector',waiverId:'w',trial:{completedOn:'2027-03-13',receiptId:'trial15'},openedAt:'2027-03-14T17:00:00Z',noticeReceiptId:'return-notice',playerRightsRequireResponse:rights};
 return {book,input};
}
function saved(book:ReturnType<typeof emptyUSRosterTransactionBook>):Extract<USGameState,{phase:'offseason'}>{
 // Minimal read-only selection/transaction fixture; no simulated games or payroll.
 return {phase:'offseason',year:2026,date:'2027-03-16',clubs:[{id:'selector'},{id:'original'}],personnel:{players:{p:{id:'p'}}},records:{rule5History:[{year:2026,picks:[pick]}],administration:{}},winter:{transactions:book},setup:{calendars:{MLB:{closing:'2027-09-27'}}}} as unknown as Extract<USGameState,{phase:'offseason'}>;
}
it('persists and resumes the formal response while keeping an unanswered or accepted return restricted',()=>{
 const {book,input}=fixture(),before=JSON.stringify(book),filed=fileUSRule5ReturnNotice(book,input);
 expect(JSON.stringify(book)).toBe(before);expect(()=>fileUSRule5ReturnNotice(filed,input)).toThrow();
 const reloaded=JSON.parse(JSON.stringify(filed));validateUSRosterTransactionBook(reloaded);
 const s=saved(reloaded);validateUSSavedRule5Returns(s);expect(usSavedRule5Restriction(s,'p',s.date)).toBe(true);
 const accepted=recordUSRule5ReturnClubResponse(reloaded,'return-p',{decision:'accept',at:'2027-03-15T17:00:00Z',basis:'user',receiptId:'club-answer'});
 expect(usSavedRule5Restriction(saved(accepted),'p',s.date)).toBe(true);expect(accepted.events).toEqual([]);expect(reloaded.rule5Returns['return-p'].clubResponse).toBeUndefined();
 const declined=recordUSRule5ReturnClubResponse(reloaded,'return-p',{decision:'reject',at:'2027-03-15T17:00:00Z',basis:'deadline',receiptId:'no-response'});
 expect(usSavedRule5Restriction(saved(declined),'p','2027-03-14')).toBe(true);expect(usSavedRule5Restriction(saved(declined),'p','2027-03-16')).toBe(false);
});
it('cross-checks consent and waiver evidence after JSON loading instead of trusting detached response fields',()=>{
 const f=fixture(true);let book=fileUSRule5ReturnNotice(f.book,f.input);
 book=recordUSAssignmentConsent(book,{id:'consent',playerId:'p',clubId:'selector',kind:'outright',level:'AAA',noticeAt:f.input.openedAt,respondedAt:'2027-03-15T17:00:00Z',decision:'accept',forfeitsTerminationPay:false});
 book=recordUSRule5ReturnPlayerResponse(book,'return-p','consent','2027-03-15T18:00:00Z','notified');
 validateUSRosterTransactionBook(JSON.parse(JSON.stringify(book)));
 for(const change of [(b:typeof book)=>{delete b.consents.consent;},(b:typeof book)=>{b.consents.consent!.decision='refuse';},(b:typeof book)=>{delete b.waivers.w!.resolved;},(b:typeof book)=>{b.rule5Returns!['return-p']!.originalClub='unrelated';}]){
  const bad=structuredClone(book);change(bad);expect(()=>validateUSRosterTransactionBook(bad)).toThrow();
 }
});
it('requires a matching saved selection and rejects future notifications at the state boundary',()=>{
 const f=fixture(),book=fileUSRule5ReturnNotice(f.book,f.input),s=saved(book);validateUSSavedRule5Returns(s);
 expect(usSavedRule5ReturnNotice(s,'p',s.date)?.id).toBe('return-p');
 const missing=structuredClone(s);missing.records.rule5History=[];expect(()=>validateUSSavedRule5Returns(missing)).toThrow();
 const future=structuredClone(s);future.date='2027-03-13';expect(()=>validateUSSavedRule5Returns(future)).toThrow();
 const changed=structuredClone(s);changed.records.rule5History![0]!.picks[0]!.date='2025-12-10';expect(()=>validateUSSavedRule5Returns(changed)).toThrow();
});
it('does not let a prior selection clearance cancel the hold of a later Rule5 selection',()=>{
 const f=fixture(),book=recordUSRule5ReturnClubResponse(fileUSRule5ReturnNotice(f.book,f.input),'return-p',{decision:'reject',at:'2027-03-15T17:00:00Z',basis:'user',receiptId:'rejected'}),s=saved(book);
 s.records.rule5History!.push({...s.records.rule5History![0]!,year:2027,picks:[{...pick,date:'2027-12-08'}]});s.date='2028-03-15';
 expect(usSavedRule5Restriction(s,'p',s.date)).toBe(true);expect(usSavedRule5ReturnNotice(s,'p',s.date)).toBeUndefined();
});
