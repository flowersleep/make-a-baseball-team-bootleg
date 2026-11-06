import type {USGameState} from './state';
import {usRule5ActiveRestriction} from './rule5-rules';
import {addCalendarDays} from './calendar';
import {USRuleError} from './types';
import {usRule5ReturnClearance} from './rule5-return-notice';
import {validateUSRosterTransactionBook} from './roster-transactions';
import {usRule5TrialCompletion} from './rule5-trial';
type Active=Exclude<USGameState,{phase:'setup'|'history'}>;
function selections(s:Active){
 const sessions=[...(s.records?.rule5History??[]),...(s.winter?.rule5&&!s.records?.rule5History?.some(r=>r.year===s.winter!.rule5!.year)?[s.winter.rule5]:[])];
 return sessions.flatMap(r=>r.picks).filter(p=>p.phase==='major');
}
function savedBook(s:Active){return s.winter?.transactions??('season' in s?s.season.rosterTransactions:undefined);}
export function usSavedRule5ReturnNotice(s:Active,id:string,date:string){
 const selected=selections(s).filter(p=>p.id===id&&p.date<=date).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
 if(!selected)return undefined;
 return Object.values(savedBook(s)?.rule5Returns??{}).filter(n=>n.playerId===id&&n.selectedOn===selected.date&&n.originalClub===selected.fromClub&&n.openedAt.slice(0,10)<=date).sort((a,b)=>Date.parse(a.openedAt)-Date.parse(b.openedAt)).at(-1);
}
/** Local bulletin references and the actual saved selection must both agree.
 * Old saves with no return record remain valid; missing facts are not synthesized. */
export function validateUSSavedRule5Returns(s:Active):void {
 const book=savedBook(s);if(!book)return;validateUSRosterTransactionBook(book);
 const picks=selections(s),date=s.date??`${s.year}-01-01`,clubs=new Set(s.clubs.map(c=>c.id));
 for(const r of Object.values(book.rule5Trials??{}))if(!s.personnel.players[r.playerId]||!picks.some(p=>p.id===r.playerId&&p.date===r.selectedOn)||r.days.some(d=>d.date>date||!clubs.has(d.clubId)))throw new USRuleError('contract');
 for(const n of Object.values(book.rule5Returns??{})){
  if(!s.personnel.players[n.playerId]||!clubs.has(n.fromClub)||!clubs.has(n.originalClub)||!picks.some(p=>p.id===n.playerId&&p.date===n.selectedOn&&p.fromClub===n.originalClub)||n.openedAt.slice(0,10)>date||n.playerResponse&&n.playerResponse.clubNotifiedAt.slice(0,10)>date||n.clubResponse&&n.clubResponse.at.slice(0,10)>date)throw new USRuleError('contract');
  if(n.trial.receiptId.startsWith('rule5-trial:')){const trial=usRule5TrialCompletion(book,n.playerId,n.selectedOn,n.openedAt.slice(0,10));if(!trial||trial.receiptId!==n.trial.receiptId||trial.completedOn!==n.trial.completedOn)throw new USRuleError('contract');}
 }
 for(const [noticeId,r] of Object.entries(book.rule5Transfers??{})){
  const n=book.rule5Returns![noticeId]!,cash=s.records?.budget?.cash.transfers?.find(t=>t.id===r.financialReceiptId);
  if(r.date>date||!cash||cash.kind!=='rule5Return'||cash.date!==r.date||cash.fromClub!==n.originalClub||cash.toClub!==n.fromClub||cash.usd!==50000)throw new USRuleError('contract');
 }
}
/** An incomplete return procedure never silently dissolves the selection hold. */
export function usSavedRule5Restriction(s:Active,id:string,date:string):boolean {
 const selected=selections(s).filter(p=>p.id===id&&p.date<=date).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);if(!selected)return false;
 const book=savedBook(s);
 if(Object.values(book?.rule5Transfers??{}).some(r=>r.salaryShare.playerId===id&&r.salaryShare.selectedOn===selected.date&&r.date<=date))return false;
 // A completed original-club rejection clears the selection hold. Acceptance
 // alone does not: ownership, the return fee and salary liability still await
 // the separate transfer transaction. A player's FA election is command-specific.
 if(Object.values(book?.rule5Returns??{}).some(n=>n.playerId===id&&n.selectedOn===selected.date&&n.originalClub===selected.fromClub&&n.clubResponse&&n.clubResponse.at.slice(0,10)<=date&&usRule5ReturnClearance(n)==='declined'))return false;
 const year=Number(selected.date.slice(0,4))+1,activeDays:Record<number,number>={};
 for(const [y,rows] of Object.entries(s.records?.administration??{}))if(Number(y)>=year&&Number(y)<=Number(date.slice(0,4))){const row=rows[id];if(row){if(row.majorActiveDays===undefined)return true;activeDays[Number(y)]=row.majorActiveDays}}
 if('season' in s&&s.year>=year){const intervals=s.season.registration.players[id]??[];activeDays[s.year]=intervals.filter(r=>r.status==='active').reduce((sum,r)=>sum+Math.max(0,(Date.parse(r.through<date?r.through:addCalendarDays(date,-1))-Date.parse(r.from))/86400000+1),0)}
 const firstClosing=`${year}${s.setup.calendars.MLB.closing.slice(4)}`;
 return usRule5ActiveRestriction({selectedOn:selected.date,date,firstMajorSeasonClosing:firstClosing,activeDays});
}
