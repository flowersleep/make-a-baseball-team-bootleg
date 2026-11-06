/** Rule5 pick: cash, ownership, reserve lists and the continuing contract are
 * one transaction. No player ability or game result is regenerated. */
import type {USGameState} from './state';
import {USRuleError} from './types';
import {US_LEVELS} from './player-supply';
import {keepValue,isPitcher} from '../../league/players';
import {TRADES} from '../../league/tuning';
import {selectedMajorContract,validatePersonnel} from './personnel';
import {recordUSCashTransfer,usCashBalance} from './cash-ledger';
import {recordUSPlayerOwnershipInPlace} from './career-transactions';
import {refreshUSLiveMarketBudgets} from './live-market-budgets';
import {nextUSRule5Club,availableUSRule5Candidates,recordUSRule5Pick,passUSRule5,beginUSRule5Selection} from './rule5-session';
import {salaryT0MinorPlayer} from './minor-payroll-calendar';
type Winter=Extract<USGameState,{phase:'offseason'}>;
export type USRule5PickProblem='turn'|'candidate'|'organization175'|'reserveLimit'|'activeLimit'|'cash'|'contract';
export function usLiveRule5PickProblem(s:Winter,club:string,id:string):USRule5PickProblem|null {
 const r=s.winter?.rule5,c=s.personnel.contracts[id];if(!r||nextUSRule5Club(r)!==club||s.date!==r.date)return 'turn';
 if(!availableUSRule5Candidates(r,club).some(p=>p.id===id)||!c)return 'candidate';
 if(!c.salaries.some(row=>row.year===s.year+1))return 'contract';
 if(s.personnel.rights[club]!.length>=175)return 'organization175';
 if(r.stage==='major'&&s.personnel.reserve40[club]!.length>=40||r.stage==='minor'&&r.protections[club]!.minor.length>=38)return 'reserveLimit';
 if(r.stage==='major'){
  const active=s.winter!.organizations[club]!.MLB,qualified=s.closingSeason.twoWayQualified;
  if(active.length>=26||isPitcher(s.personnel.players[id]!)&&!qualified.includes(id)&&active.filter(pid=>isPitcher(s.personnel.players[pid]!)&&!qualified.includes(pid)).length>=13)return 'activeLimit';
 }
 if(usCashBalance(s.records.budget!.cash,club)<(r.stage==='major'?100000:24000))return 'cash';return null;
}
export function pickUSLiveRule5(s:Winter,club:string,id:string):void {
 if(usLiveRule5PickProblem(s,club,id))throw new USRuleError('draftPick');
 const w=s.winter!,r=w.rule5!,c=s.personnel.contracts[id]!,oldClub=c.clubId,phase=r.stage,year=s.year+1;
 const pick=recordUSRule5Pick(r,club,id,c),receiptId=`rule5:${s.year}:${phase}:${id}`,career=s.personnel.careers[id]!;
 const next=phase==='major'?selectedMajorContract(c,career,year):{contract:structuredClone(c),career:structuredClone(career)};
 if(phase==='major'&&c.kind==='minor')next.contract.signedOn=s.date;
 next.contract.clubId=club;next.career.continuousClubSince=s.year;
 s.personnel.rights[oldClub]=s.personnel.rights[oldClub]!.filter(pid=>pid!==id);s.personnel.rights[club]!.push(id);
 s.personnel.reserve40[oldClub]=s.personnel.reserve40[oldClub]!.filter(pid=>pid!==id);if(phase==='major')s.personnel.reserve40[club]!.push(id);
 s.personnel.contracts[id]=next.contract;s.personnel.careers[id]=next.career;s.personnel.players[id]!.teamId=club;
 if(phase==='major')delete s.records.annualBook.minorTerms[id];
 for(const org of Object.values(w.organizations))for(const level of US_LEVELS)org[level]=org[level].filter(pid=>pid!==id);
 const level=phase==='major'?'MLB':'AAA';w.organizations[club]![level].push(id);s.placements[id]=level;
 s.records.budget!.cash=recordUSCashTransfer(s.records.budget!.cash,{id:receiptId,date:s.date,fromClub:club,toClub:oldClub,usd:pick.feeUSD,kind:phase==='major'?'rule5Major':'rule5Minor',receiptId});
 recordUSPlayerOwnershipInPlace(s.records.budget!.ownership,s.personnel,s.records.entries,id,s.date);
 validatePersonnel(s.personnel);refreshUSLiveMarketBudgets(s);
}
function cpuBudgetFits(s:Winter,club:string,id:string):boolean {
 const c=s.personnel.contracts[id]!,r=s.winter!.rule5!,m=s.offseason.market!,n=s.offseason.minorMarket!,year=s.year+1;
 if(r.stage==='major')return c.salaries.filter(row=>row.year>=year).every(row=>(m.budgets[club]!.committedPayroll[row.year]??0)+row.majorUSD<=m.budgets[club]!.payrollLimitUSD);
 return c.salaries.filter(row=>row.year>=year).every(row=>{
  const calendar=n.calendars[club]?.[row.year];if(!calendar)return false;
  const cost=c.kind==='minor'?salaryT0MinorPlayer(calendar,`${row.year}-01-01`,'AAA','minor',row.minorWeeklyUSD).usd:c.majorSalaryGuaranteed?row.majorUSD:Math.max(row.minorAnnualUSD??0,row.minorWeeklyUSD*(Date.parse(calendar.levels.AAA.paidSeasonClosing)-Date.parse(calendar.levels.AAA.paidSeasonOpening)+86400000)/86400000/7);
  return (n.budgets[club]!.committedPayroll[row.year]??0)+cost<=n.budgets[club]!.annualLimitUSD;
 });
}
export function chooseUSCPURule5Pick(s:Winter,club:string):string|null {
 const r=s.winter!.rule5!,year=s.year+1;
 // Capacity is common to every candidate. Reject a full organization before
 // constructing thousands of identical eligibility queries for every club.
 if(s.personnel.rights[club]!.length>=175||r.stage==='major'&&(s.personnel.reserve40[club]!.length>=40||s.winter!.organizations[club]!.MLB.length>=26)||r.stage==='minor'&&r.protections[club]!.minor.length>=38)return null;
 const pool=availableUSRule5Candidates(r,club).filter(c=>!usLiveRule5PickProblem(s,club,c.id)&&cpuBudgetFits(s,club,c.id)).sort((a,b)=>keepValue(s.personnel.players[b.id]!,year)-keepValue(s.personnel.players[a.id]!,year)||a.id.localeCompare(b.id,'en'));
 for(const c of pool){
  const candidate=s.personnel.players[c.id]!,mates=(r.stage==='major'?s.winter!.organizations[club]!.MLB:s.personnel.rights[club]!.filter(id=>!s.personnel.reserve40[club]!.includes(id))).map(id=>s.personnel.players[id]!);
  const same=r.stage==='major'?mates.filter(p=>isPitcher(candidate)?isPitcher(p)&&p.role===candidate.role:!isPitcher(p)&&p.position===candidate.position):mates;
  if(same.length){const gain=keepValue(candidate,year)-Math.min(...same.map(p=>keepValue(p,year)));if(r.stage==='major'?gain>=TRADES.waiverMargin:gain>0)return c.id;}
 }return null;
}
/** Stops at every user's turn. No user pass or selection is manufactured. */
export function advanceUSLiveRule5(s:Winter):void {
 const r=s.winter?.rule5;if(!r||s.date!==r.date)throw new USRuleError('calendar');
 if(r.stage==='protection')beginUSRule5Selection(r);
 while(r.stage!=='complete'){
  const club=nextUSRule5Club(r)!;if(club===s.userClub)return;
  const id=chooseUSCPURule5Pick(s,club);if(id)pickUSLiveRule5(s,club,id);else passUSRule5(r,club);
 }
 if(!s.records.rule5History?.some(p=>p.year===s.year))s.records.rule5History=[...(s.records.rule5History??[]),structuredClone(r)];
}
