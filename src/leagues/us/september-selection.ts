/** S-current: a vacant reserve slot may solve a real September role shortage.
 * Preview is read-only; selection, recall and contract evidence commit together. */
import {currentValue,isPitcher} from '../../league/players';
import {usSeasonView,usSeasonData,type USPlayingState} from './state';
import {US_LEVELS} from './player-supply';
import {expandUSSeptemberRoster,captureUSPostseasonEligibility} from './season-calendar';
import {advanceUSRegistration} from './season';
import {advanceUSLiveSeasonAdministration} from './live-season-administration';
import {usPlayingMarketView,commitUSPlayingMarketView} from './in-season-market';
import {refreshUSLiveMarketBudgets} from './live-market-budgets';
import {usLiveWinterRosterContext} from './live-roster-context';
import {applyUSRosterTransaction} from './roster-transactions';
import {recordUSPlayerOwnershipInPlace} from './career-transactions';
import {addCalendarDays} from './calendar';
import {USRuleError} from './types';
import {MAJOR_MINIMUM_USD_2026} from './contracts';
import {septemberRemainingBase,validateUSSeptemberMinimum,type USSeptemberMinimumReceipt} from './september-budget';

export function needsUSSeptemberSelection(s:USPlayingState,club:string):boolean {
 if(!s.date||s.date<`${s.year}-09-01`||s.date>s.season.registration.closing||s.season.trainingReserve?.includes(club))return false;
 if(s.season.organizations[club]?.MLB.length===28)return false;
 const season=usSeasonView(s);season.organizations=structuredClone(season.organizations);
 try{expandUSSeptemberRoster(season,club,s.date);return false;}catch(e){if(!(e instanceof USRuleError)||e.code!=='roster')throw e;return true;}
}
/** A CPU may examine many candidates against the same unchanged organization.
 * Build its read-only budget projection once, not one entire market per player. */
function septemberBudgetView(s:USPlayingState){
 const v=usPlayingMarketView(s);
 v.offseason=structuredClone(v.offseason);v.winter={...v.winter!};refreshUSLiveMarketBudgets(v);return v;
}
function previewWithBudget(s:USPlayingState,club:string,id:string,v:ReturnType<typeof septemberBudgetView>){
 if(!needsUSSeptemberSelection(s,club)||!s.freeAgency||!s.date||s.season.liveAdministration?.through!==addCalendarDays(s.date,-1)||s.personnel.reserve40[club]!.length>=40||s.personnel.reserve40[club]!.includes(id)||s.personnel.contracts[id]?.clubId!==club)throw new USRuleError('roster');
 const org=s.season.organizations[club]!,level=US_LEVELS.find(l=>l!=='MLB'&&org[l].includes(id));
 if(!level||org[level].length<=18||!org[level].some(p=>p!==id&&isPitcher(s.personnel.players[p]!)))throw new USRuleError('roster');
 const budget=v.offseason.market!.budgets[club]!,c=s.personnel.contracts[id]!;
 let exception:USSeptemberMinimumReceipt|undefined;
 if(c.kind==='minor'&&c.salaries.filter(r=>r.year>=s.year).some(r=>(budget.committedPayroll[r.year]??0)+r.majorUSD>budget.payrollLimitUSD)){
  const rows=c.salaries.filter(r=>r.year>=s.year),annualUSD=rows.find(r=>r.year===s.year)?.majorUSD;
  if(annualUSD!==MAJOR_MINIMUM_USD_2026||rows.some(r=>r.majorUSD!==MAJOR_MINIMUM_USD_2026))throw new USRuleError('contract');
  const {opening,closing}=s.season.registration;
  exception={policy:'S-min',date:s.date,clubId:club,playerId:id,opening,closing,payrollLimitUSD:budget.payrollLimitUSD,
   committedPayrollUSD:budget.committedPayroll[s.year]??0,annualUSD,cashUSD:budget.cashUSD,
   remainingBaseUSD:septemberRemainingBase(annualUSD,s.date,opening,closing),overBudgetUSD:(budget.committedPayroll[s.year]??0)+annualUSD-budget.payrollLimitUSD};
  validateUSSeptemberMinimum(exception);
 }
 let staged=applyUSRosterTransaction(s.personnel,v.winter!.organizations,v.winter!.transactions,{requestId:`september-select:${s.date}:${id}`,date:s.date,kind:'select',id,activate:true},usLiveWinterRosterContext(v,id));
 if(staged.blocked.length)throw new USRuleError('roster');
 const season=usSeasonView(s);season.players=staged.personnel.players;season.reserve40=staged.personnel.reserve40;season.organizations=structuredClone(staged.organizations);
 expandUSSeptemberRoster(season,club,s.date);
 for(const recalled of season.organizations[club]!.MLB.filter(p=>!staged.organizations[club]!.MLB.includes(p))){
  staged=applyUSRosterTransaction(staged.personnel,staged.organizations,staged.transactions,{requestId:`september-recall:${s.date}:${recalled}`,date:s.date,kind:'recall',id:recalled,exception:'none'},usLiveWinterRosterContext(v,recalled));
  if(staged.blocked.length)throw new USRuleError('roster');
 }
 if(exception)(staged.transactions.septemberMinimums??={})[`september-select:${s.date}:${id}`]=exception;
 return staged;
}
export function previewUSSeptemberSelection(s:USPlayingState,club:string,id:string){
 return previewWithBudget(s,club,id,septemberBudgetView(s));
}
function commitSelection(s:USPlayingState,club:string,id:string,staged:ReturnType<typeof previewWithBudget>):void {
 const v=usPlayingMarketView(s),w=v.winter!;
 v.personnel=staged.personnel;w.organizations=staged.organizations;w.transactions=staged.transactions;
 if(s.personnel.contracts[id]!.kind==='minor')delete s.records!.annualBook.minorTerms[id];
 for(const [level,ids] of Object.entries(w.organizations[club]!))for(const pid of ids)v.placements[pid]=level as typeof v.placements[string];
 recordUSPlayerOwnershipInPlace(s.records!.budget!.ownership,v.personnel,s.records!.entries,id,s.date!);
 refreshUSLiveMarketBudgets(v);commitUSPlayingMarketView(s,v);
}
export function selectUSSeptemberPlayerInPlace(s:USPlayingState,club:string,id:string):void {
 commitSelection(s,club,id,previewUSSeptemberSelection(s,club,id));
}
/** Return false for a user's needed choice or a CPU with no legal budgeted
 * candidate. Never force a reserve deletion or create a replacement player. */
export function prepareUSSeptemberSelections(s:USPlayingState):boolean {
 for(const c of s.clubs){
  if(!needsUSSeptemberSelection(s,c.id))continue;
  if(c.id===s.userClub)return false;
  const ids=s.personnel.rights[c.id]!.filter(id=>!s.personnel.reserve40[c.id]!.includes(id)).sort((a,b)=>currentValue(s.personnel.players[b]!)-currentValue(s.personnel.players[a]!)||a.localeCompare(b,'en'));
  const view=septemberBudgetView(s);let staged:ReturnType<typeof previewWithBudget>|undefined,selectedId:string|undefined;
  for(const id of ids)try{staged=previewWithBudget(s,c.id,id,view);selectedId=id;break;}catch(e){if(!(e instanceof USRuleError)||!['roster','contract'].includes(e.code))throw e;}
  const selected=!!staged&&!!selectedId;
  if(!selected)return false;
  commitSelection(s,c.id,selectedId!,staged!);
 }
 return true;
}
/** Freeze August eligibility before a September selection adds a reserve
 * player. Stop on September1 for a user's choice before observing that day. */
export function prepareUSSeptemberTransition(s:USPlayingState,targetDate:string):boolean {
 const start=`${s.year}-09-01`,cutoff=`${s.year}-08-31`;
 if(!s.freeAgency||targetDate<start||targetDate>s.season.registration.closing||s.clubs.every(c=>s.season.trainingReserve?.includes(c.id)||s.season.organizations[c.id]?.MLB.length===28))return true;
 const season=usSeasonView(s),a=season.liveAdministration!;
 if(!s.records||!a.through||a.through>cutoff)throw new USRuleError('calendar');
 advanceUSLiveSeasonAdministration(season,s.personnel,s.records.entries,a,cutoff);advanceUSRegistration(season,cutoff);captureUSPostseasonEligibility(season);
 s.date=start;s.season=usSeasonData(season);return prepareUSSeptemberSelections(s);
}
