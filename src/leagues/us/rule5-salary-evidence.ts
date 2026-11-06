/** Read MLR5(g)(4) evidence from the actual previous championship season.
 * Bootstrap salary estimates and absent records cannot prove this baseline. */
import type {USMarketContext} from './market-context';
import type {USRule5Pick} from './rule5-session';
import type {MinorLevel} from './types';
import {USRuleError} from './types';
import {validateUSPayrollLedger} from './payroll-ledger';
import type {USRule5SalaryShare} from './rule5-return-salary';
import {validateUSRule5SalaryShare} from './rule5-return-salary';
export function quoteUSRule5SalaryShare(s:USMarketContext,pick:USRule5Pick,noticeId:string,level:MinorLevel):USRule5SalaryShare {
 const year=Number(pick.date.slice(0,4)),completed=s.records.completedSeasons?.find(a=>a.year===year),historic=s.records.archives.find(a=>a.year===year);
 const ledger=completed?.financialPayroll?.ledger??completed?.administration.payroll??historic?.payroll,pay=completed?.payrollReceipt??historic?.payrollReceipt;
 const games=(completed?.scores??historic?.regular??[]).filter(g=>g.level==='MLB'),opening=games.map(g=>g.date).sort()[0],closing=games.map(g=>g.date).sort().at(-1);
 const contract=s.personnel.contracts[pick.id];
 if(pick.phase!=='major'||!ledger||!pay?.complete||!opening||!closing||!contract||contract.kind!=='major'||s.date<=pick.date||!pick.contractAtSelection)throw new USRuleError('contract');
 validateUSPayrollLedger(ledger);
 const rows=ledger.players[pick.id]?.filter(r=>r.from<=closing&&r.through>=opening);
 if(!rows?.length||rows[0]!.from>opening||rows.at(-1)!.through<closing)throw new USRuleError('contract');
 const major=rows.some(r=>r.employment!=='unpaid'&&r.contractKind==='major'),minorEntire=rows.every(r=>r.employment!=='unpaid'&&r.contractKind==='minor');
 if(!major&&!minorEntire)throw new USRuleError('contract');
 const prior=pay.players[pick.id],original=pick.contractAtSelection.salaries.find(r=>r.year===Number(s.date.slice(0,4)));
 if(major&&!prior||minorEntire&&(!original||pick.contractAtSelection.kind!=='minor'))throw new USRuleError('contract');
 const share:USRule5SalaryShare={version:1,policy:'R-pay',noticeId,receiptId:`rule5-salary:${noticeId}`,playerId:pick.id,originalClub:pick.fromClub,returningClub:contract.clubId,from:s.date,through:`${Math.max(...contract.salaries.map(r=>r.year))}-12-31`,selectedOn:pick.date,sourceYear:year,evidenceReceiptId:`observed-payroll:${year}:${pick.id}`,returnedLevel:level,baseline:major?{kind:'priorMajorUPC',actualBaseballSalaryUSD:prior!.majorUSD+prior!.minorSplitUSD+prior!.minorT0USD}:{kind:'minorUPC',originalWeeklyUSD:original!.minorWeeklyUSD}};
 validateUSRule5SalaryShare(share);return share;
}
