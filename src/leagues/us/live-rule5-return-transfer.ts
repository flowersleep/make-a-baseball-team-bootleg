/** Complete an accepted return only after its actual cash/contract evidence is
 * available. Call on the coordinator's private draft, before that day's pay. */
import type {USMarketContext} from './market-context';
import type {MinorLevel} from './types';
import {USRuleError} from './types';
import {applyUSRosterTransaction} from './roster-transactions';
import {quoteUSRule5SalaryShare} from './rule5-salary-evidence';
import {recordUSCashTransfer} from './cash-ledger';
import {recordUSPlayerOwnershipInPlace} from './career-transactions';
import {usLiveWinterRosterContext} from './live-roster-context';
import {synchronizeUSRule5Lists} from './live-rule5-changes';
import {refreshUSLiveMarketBudgets} from './live-market-budgets';
import {invalidateUSOpeningForClaims} from './opening-invalidation';
export function completeUSLiveRule5Return(s:USMarketContext,noticeId:string,level:MinorLevel):void {
 const w=s.winter,b=s.records.budget,n=w?.transactions.rule5Returns?.[noticeId];
 if(!w||!b||!n)throw new USRuleError('contract');
 const sessions=[...(s.records.rule5History??[]),...(w.rule5?[w.rule5]:[])],pick=sessions.flatMap(r=>r.picks).find(p=>p.id===n.playerId&&p.date===n.selectedOn&&p.fromClub===n.originalClub);
 if(!pick)throw new USRuleError('contract');
 const share=quoteUSRule5SalaryShare(s,pick,noticeId,level),receiptId=`rule5-return:${noticeId}`;
 const result=applyUSRosterTransaction(s.personnel,w.organizations,w.transactions,{kind:'rule5Return',requestId:receiptId,id:n.playerId,date:s.date,noticeId,level,financialReceiptId:receiptId,salaryShare:share},usLiveWinterRosterContext(s,n.playerId));
 if(result.blocked.length)throw new USRuleError('roster');
 const cash=recordUSCashTransfer(b.cash,{id:receiptId,receiptId,date:s.date,kind:'rule5Return',fromClub:n.originalClub,toClub:n.fromClub,usd:50000});
 const ownership={...b.ownership,players:{...b.ownership.players}};
 recordUSPlayerOwnershipInPlace(ownership,result.personnel,s.records.entries,n.playerId,s.date);
 s.personnel=result.personnel;w.organizations=result.organizations;w.transactions=result.transactions;b.cash=cash;b.ownership=ownership;s.placements[n.playerId]=level;
 synchronizeUSRule5Lists(s);invalidateUSOpeningForClaims(s);refreshUSLiveMarketBudgets(s);
}
