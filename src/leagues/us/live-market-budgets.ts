/** Reconcile bids with the contracts actually owned after expansion, recruitment
 * or a release. Market snapshots never remain on pre-transaction commitments. */
import type {USMarketContext} from './market-context';
import {usCashBalance} from './cash-ledger';
import {salaryT0MinorPlayer} from './minor-payroll-calendar';
import {USRuleError} from './types';
import {projectUSRule5ReturnSalary} from './rule5-return-budget';
type Winter=USMarketContext;
export function refreshUSLiveMarketBudgets(s:Winter):void {
 const m=s.offseason.market,n=s.offseason.minorMarket;if(!m||!n||!s.winter||!s.records.budget)return;
 for(const club of s.clubs){
  const major=m.budgets[club.id]!,minor=n.budgets[club.id]!,selected:Record<number,number>={};
  major.cashUSD=minor.cashUSD=Math.max(0,usCashBalance(s.records.budget.cash,club.id));
  major.committedPayroll={};minor.committedPayroll={};
  for(const id of s.personnel.rights[club.id]!){
   const c=s.personnel.contracts[id]!,placement=s.placements[id];if(!placement)throw new USRuleError('roster');
   const allocation=Object.values(s.winter.transactions.rule5Transfers??{}).find(r=>r.salaryShare.playerId===id&&r.salaryShare.originalClub===club.id&&r.date<=s.date&&r.salaryShare.through>=s.date);
   for(const row of c.salaries.filter(r=>r.year>=m.year)){
    if(allocation&&row.year<=Number(allocation.salaryShare.through.slice(0,4))){
     if(s.personnel.reserve40[club.id]!.includes(id))selected[row.year]=(selected[row.year]??0)+1;
     const cost=projectUSRule5ReturnSalary(s,c,allocation.salaryShare,placement,row.year).original;
     major.committedPayroll[row.year]=(major.committedPayroll[row.year]??0)+(cost?.majorUSD??0);
     minor.committedPayroll[row.year]=(minor.committedPayroll[row.year]??0)+(cost?.minorSplitUSD??0);
     continue;
    }
    if(c.kind==='major'){
     major.committedPayroll[row.year]=(major.committedPayroll[row.year]??0)+row.majorUSD;
     if(s.personnel.reserve40[club.id]!.includes(id))selected[row.year]=(selected[row.year]??0)+1;
    }
    const calendar=n.calendars[club.id]?.[row.year];if(!calendar)continue;
    const level=placement==='MLB'||placement==='Reserve'?'AAA':placement;
    let usd=0;
    if(c.kind==='minor')usd=salaryT0MinorPlayer(calendar,`${row.year}-01-01`,level,'minor',row.minorWeeklyUSD).usd;
    else if(!c.majorSalaryGuaranteed&&placement!=='MLB'){
     const dates=calendar.levels[level],days=Math.round((Date.parse(dates.paidSeasonClosing)-Date.parse(dates.paidSeasonOpening))/86400000)+1;
     usd=Math.max(row.minorAnnualUSD??0,row.minorWeeklyUSD*days/7);
    }
    minor.committedPayroll[row.year]=(minor.committedPayroll[row.year]??0)+usd;
   }
  }
  for(const r of Object.values(s.winter.transactions.rule5Transfers??{}))if(r.salaryShare.returningClub===club.id&&r.date<=s.date&&r.salaryShare.through>=s.date){
   const share=r.salaryShare,c=s.personnel.contracts[share.playerId],level=s.placements[share.playerId];
   if(!c||c.clubId!==share.originalClub||!level)throw new USRuleError('contract');
   for(const row of c.salaries.filter(r=>r.year>=m.year&&r.year<=Number(share.through.slice(0,4)))){
    const cost=projectUSRule5ReturnSalary(s,c,share,level,row.year).returning;
    major.committedPayroll[row.year]=(major.committedPayroll[row.year]??0)+(cost?.majorUSD??0);
    minor.committedPayroll[row.year]=(minor.committedPayroll[row.year]??0)+(cost?.minorSplitUSD??0);
   }
  }
  for(const year of Object.keys(minor.committedPayroll))minor.committedPayroll[year]=Math.round(minor.committedPayroll[year]!*100)/100;
  for(const year of Object.keys(major.committedPayroll))major.committedPayroll[year]=Math.ceil(major.committedPayroll[year]!);
  major.rosterMinimumReservations=Object.fromEntries(Array.from({length:Math.max(4,...Object.keys(major.committedPayroll).map(y=>Number(y)-m.year+1))},(_,i)=>[m.year+i,Array.from({length:Math.max(0,26-(selected[m.year+i]??0))},()=>780000)]));
 }
 s.winter.budgets=structuredClone(m.budgets);
}
