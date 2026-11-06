/** Observed daily activity and salary entitlement. This module never resolves a
 * contract, option consent, waiver, retirement, or historical F1 decision. Call it
 * before playing the next date or changing that date's roster. */
import type {USSeason} from './season';
import type {USPersonnel} from './personnel';
import type {USFirstEntryRecord} from './entry-record';
import type {USCareerYearFacts} from './annual-career';
import type {USHistoricalMinorPostseason} from './historical-minor-postseason';
import {historicalAffiliates} from './historical-affiliates';
import {US_LEVELS,type USLevel} from './player-supply';
import {USRuleError,MINOR_LEVELS,type MinorLevel} from './types';
import {addCalendarDays,validISODate} from './calendar';
import {prepareUSSeasonDate} from './season-calendar';
import {createUSPayrollLedger,payrollAssignment,offseasonUSMinorPayrollAssignment,recordUSPayrollDay,settleUSPayroll,type USPayrollAssignment,type USPayrollLedger} from './payroll-ledger';
import {createUSPayrollClubCalendars} from './payroll-calendars';
import type {USLiveWinterFacts} from './live-season-close';
import type {USRosterTransactionBook} from './roster-transactions';
import {recordUSPayrollContractEvidence} from './payroll-contract-evidence';
import {observeUSRule5TrialDay} from './rule5-trial';
import {attachUSRule5SalaryShares} from './rule5-salary-observation';

export interface USLivePlayerActivity {professionalActiveDays:number;minorActiveDays:number;thirdDays:number}
export interface USLiveSeasonAdministration {
 version:1;year:number;through:string|null;
 activity:Record<string,USLivePlayerActivity>;
 /** Actual active-list windows, distinct from T0's longer Rookie paid season. */
 calendarDays:Record<string,{from:string;through:string;days:number}>;
 payroll:USPayrollLedger;
}
type EntryDates=Record<string,Pick<USFirstEntryRecord,'firstSignedOn'>>;
type DesignatedPlayers=USRosterTransactionBook['designated'];
type Bounds={from:string;through:string};
const regularCache=new WeakMap<USSeason,Map<string,Bounds>>();
export function usRegularActivityBounds(s:USSeason):Map<string,Bounds> {
 let cached=regularCache.get(s);if(cached)return cached;
 const historical=s.clubs.length===30,affiliates=historical?historicalAffiliates():[];
 const membership=new Map(affiliates.map(a=>[a.club+'|'+a.level,String(a.league)]));
 const group=(club:string,level:USLevel)=>level==='MLB'?'MLB':historical?membership.get(club+'|'+level):level;
 const leagues=new Map<string,Bounds>();
 for(const g of s.schedule)for(const club of new Set([g.home,g.away])){
  const key=group(club,g.level);if(!key)throw new USRuleError('clubs');
  const b=leagues.get(key);if(!b)leagues.set(key,{from:g.date,through:g.date});else{if(g.date<b.from)b.from=g.date;if(g.date>b.through)b.through=g.date}
 }
 cached=new Map();
 for(const c of s.clubs)for(const level of US_LEVELS){const key=group(c.id,level),b=key?leagues.get(key):undefined;if(!b)throw new USRuleError('calendar');cached.set(c.id+'|'+level,b)}
 regularCache.set(s,cached);return cached;
}
/** A qualified affiliate remains active on the rest days between its rounds. The
 * losing club stops the following day; AAA champions remain active until nationals. */
function continuesMinorPostseason(s:USSeason,club:string,level:MinorLevel,historical?:USHistoricalMinorPostseason):boolean {
 const m1=s.minorPostseasons?.[level];
 if(m1){
  if(m1.champion)return false;
  const own=m1.series.filter(m=>m.high===club||m.low===club);
  return own.length>0&&!own.some(m=>m.winner&&m.winner!==club);
 }
 const history=historical??s.historicalMinorPostseason;if(!history)return false;
 const league=Object.values(history.leagues).find(l=>l.level===level&&l.series.some(m=>m.high===club||m.low===club));
 if(!league)return false;
 const own=league.series.filter(m=>m.high===club||m.low===club);
 if(own.some(m=>m.winner&&m.winner!==club))return false;
 if(!league.champion)return true;
 if(league.kind!=='tripleA'||league.champion!==club)return false;
 return !history.national?.winner;
}
export function usClubActiveOn(s:USSeason,club:string,level:USLevel,date:string,historical?:USHistoricalMinorPostseason):boolean {
 const b=usRegularActivityBounds(s).get(club+'|'+level);if(!b||date<b.from)return false;
 if(date<=b.through)return true;
 return level!=='MLB'&&continuesMinorPostseason(s,club,level,historical);
}
export function createUSLiveSeasonAdministration(year:number):USLiveSeasonAdministration {
 return {version:1,year,through:null,activity:{},calendarDays:{},payroll:createUSPayrollLedger(year)};
}
export function assertUSLiveSeasonAdministration(a:USLiveSeasonAdministration,s:USSeason):void {
 if(a.version!==1||a.year!==s.year||a.payroll.year!==s.year||a.through!==a.payroll.through||a.through!==null&&(!validISODate(a.through)||Number(a.through.slice(0,4))!==s.year))throw new USRuleError('calendar');
 for(const [id,row] of Object.entries(a.activity))if(!s.players[id]||[row.professionalActiveDays,row.minorActiveDays,row.thirdDays].some(n=>!Number.isSafeInteger(n)||n<0||n>366)||row.minorActiveDays>row.professionalActiveDays||row.thirdDays+row.professionalActiveDays>366)throw new USRuleError('roster');
 for(const [key,b] of Object.entries(a.calendarDays))if(!usRegularActivityBounds(s).has(key)||!validISODate(b.from)||!validISODate(b.through)||b.from>b.through||!a.through||b.through>a.through||!Number.isSafeInteger(b.days)||b.days<1||b.days>366)throw new USRuleError('calendar');
}
/** Observe consecutive days with the roster belonging to each day. September recalls
 * are applied by the shared calendar before September 1 is recorded. No future
 * roster may be applied retroactively across an unobserved transaction boundary. */
export function advanceUSLiveSeasonAdministration(s:USSeason,personnel:USPersonnel,entries:EntryDates,a:USLiveSeasonAdministration,date:string,historical?:USHistoricalMinorPostseason):void {
 if(a.year!==s.year||!validISODate(date)||Number(date.slice(0,4))!==s.year||a.through&&date<a.through||a.payroll.through!==a.through)throw new USRuleError('calendar');
 const played=[s.scores.at(-1)?.date,s.postseason?.scores.at(-1)?.date,(historical??s.historicalMinorPostseason)?.scores.at(-1)?.date,...Object.values(s.minorPostseasons??{}).map(p=>p.scores.at(-1)?.date)].filter((d):d is string=>!!d).sort().at(-1);
 if(played&&(!a.through||played>a.through))throw new USRuleError('calendar');
 if(date===a.through)return;
 const observedFrom=a.through?addCalendarDays(a.through,1):`${s.year}-01-01`;
 for(let day=observedFrom;day<=date;day=addCalendarDays(day,1)){
  prepareUSSeasonDate(s,day);
  if(s.rosterTransactions?.rule5Trials){
   const attending=new Map<string,string>();
   for(const r of Object.values(s.rosterTransactions.rule5Trials)){
    const id=r.playerId,c=personnel.contracts[id],p=personnel.players[id];
    if(c&&p&&!s.trainingReserve?.includes(c.clubId)&&s.organizations[c.clubId]?.MLB.includes(id)&&!s.rosterTransactions.designated[id]&&(day<r.majorOpening||usClubActiveOn(s,c.clubId,'MLB',day,historical))&&!p.injuries?.some(i=>i.date<=day&&addCalendarDays(i.date,i.days)>=day))attending.set(id,c.clubId);
   }
   observeUSRule5TrialDay(s.rosterTransactions,day,attending);
  }
  const assignments:Record<string,USPayrollAssignment>={};
  for(const club of s.clubs)for(const level of US_LEVELS){
   const reserve=level==='MLB'&&s.trainingReserve?.includes(club.id),active=usClubActiveOn(s,club.id,level,day,historical);
   if(active){const key=club.id+'|'+level,b=a.calendarDays[key];if(!b)a.calendarDays[key]={from:day,through:day,days:1};else{if(day!==addCalendarDays(b.through,1))throw new USRuleError('calendar');b.through=day;b.days++}}
   for(const id of s.organizations[club.id]![level]){
    const contract=personnel.contracts[id],entry=entries[id];if(!contract||!entry||contract.clubId!==club.id)throw new USRuleError('contract');
    assignments[id]=payrollAssignment(contract,s.year,entry.firstSignedOn,reserve?'Reserve':level,'active');
    if(!active||day<entry.firstSignedOn)continue;
    const row=a.activity[id]??={professionalActiveDays:0,minorActiveDays:0,thirdDays:0};
    if(reserve)row.thirdDays++;
    else{row.professionalActiveDays++;if(level!=='MLB')row.minorActiveDays++}
   }
  }
  // XIX(G): designation retains Major UPC salary and service, but is not an
  // Active List appearance/activity day. Registration is observed separately.
  for(const [id,d] of Object.entries(s.rosterTransactions?.designated??{})){
   const contract=personnel.contracts[id],entry=entries[id];
   if(assignments[id]||!contract||contract.kind!=='major'||!entry||contract.clubId!==d.clubId||!personnel.rights[d.clubId]?.includes(id))throw new USRuleError('roster');
   if(d.from>day)throw new USRuleError('calendar');
   assignments[id]=payrollAssignment(contract,s.year,entry.firstSignedOn,'MLB','active');
  }
  for(const [club,ids] of Object.entries(s.foundingTraining?.rosters??{}))for(const id of ids){
   const contract=personnel.contracts[id],entry=entries[id],calendar=s.foundingTraining!.calendars[club];
   if(assignments[id]||!contract||contract.kind!=='minor'||!entry||contract.clubId!==club||!calendar)throw new USRuleError('roster');
   assignments[id]=payrollAssignment(contract,s.year,entry.firstSignedOn,'Rookie','contractOnly');
   const period=calendar.minor.levels.Rookie.periods.find(p=>day>=p.from&&day<=p.through);
   if(!period)throw new USRuleError('calendar');
   if(day>=entry.firstSignedOn&&period.kind!=='deadPeriod')(a.activity[id]??={professionalActiveDays:0,minorActiveDays:0,thirdDays:0}).thirdDays++;
  }
  attachUSRule5SalaryShares(assignments,personnel.contracts,s.rosterTransactions,day);
  recordUSPayrollDay(a.payroll,day,assignments);a.through=day;
 }
 recordUSPayrollContractEvidence(a.payroll,observedFrom,date,personnel.contracts);
}
/** Observe an offseason interval before committing its next transaction. Its current
 * future-year minor UPC only grants documented T0 offseason training pay from its
 * actual signature. It never supplies this year's game salary from next year's row.
 * Newly signed, unassigned players require an explicit payroll level. No game,
 * roster activity, September recall or service is added. */
export function advanceUSLivePayrollThrough(s:Pick<USSeason,'year'|'organizations'|'trainingReserve'|'rosterTransactions'>,personnel:USPersonnel,entries:EntryDates,a:Pick<USLiveSeasonAdministration,'year'|'through'|'payroll'>,date:string,placements:Record<string,USLevel|'Reserve'>={},designated:DesignatedPlayers={}):void {
 if(a.year!==s.year||!validISODate(date)||Number(date.slice(0,4))!==s.year||a.through&&date<a.through||a.payroll.through!==a.through)throw new USRuleError('calendar');
 if(date===a.through)return;
 const assignments:Record<string,USPayrollAssignment>={};
 for(const [club,owned] of Object.entries(personnel.rights))for(const id of owned){
  const contract=personnel.contracts[id],entry=entries[id];if(!contract||!entry||contract.clubId!==club)throw new USRuleError('contract');
  const assigned=US_LEVELS.find(level=>s.organizations[club]?.[level].includes(id));
  const d=designated[id],from=a.through?addCalendarDays(a.through,1):`${s.year}-01-01`;
  if(d&&(contract.kind!=='major'||d.clubId!==club||d.from>from))throw new USRuleError('roster');
  const level=d?'MLB':placements[id]??(assigned==='MLB'&&s.trainingReserve?.includes(club)?'Reserve':assigned);if(!level)throw new USRuleError('roster');
  if(contract.salaries.some(row=>row.year===s.year))assignments[id]=payrollAssignment(contract,s.year,entry.firstSignedOn,level,'active');
  else{
   const from=a.through?addCalendarDays(a.through,1):`${s.year}-01-01`;
   if(!contract.signedOn||contract.signedOn>from||contract.signedYear!==s.year+1||Number(contract.signedOn.slice(0,4))!==s.year)throw new USRuleError('contract');
   if(contract.kind==='minor'){
    if(level==='MLB'||level==='Reserve')throw new USRuleError('roster');
    assignments[id]=offseasonUSMinorPayrollAssignment(contract,s.year,level);
   }
   // A next-season Major UPC creates no present-year T0 or game salary. The old
   // contract's observed intervals remain in the ledger; dated bonuses are separate.
  }
 }
 const observedFrom=a.through?addCalendarDays(a.through,1):`${s.year}-01-01`;
 for(let day=observedFrom;day<=date;day=addCalendarDays(day,1)){attachUSRule5SalaryShares(assignments,personnel.contracts,s.rosterTransactions,day);recordUSPayrollDay(a.payroll,day,assignments);a.through=day}
 recordUSPayrollContractEvidence(a.payroll,observedFrom,date,personnel.contracts);
}
export function liveUSCareerYearFacts(s:USSeason,personnel:USPersonnel,a:USLiveSeasonAdministration):Record<string,USCareerYearFacts> {
 assertUSLiveSeasonAdministration(a,s);
 const ids=new Set([...Object.values(personnel.rights).flat(),...Object.keys(s.registration.players)]),facts:Record<string,USCareerYearFacts>={};
 for(const id of ids){
  const line=s.lines.MLB[id],activity=a.activity[id],registered=s.registration.players[id];
  if(!personnel.players[id]||!registered)throw new USRuleError('roster');
  facts[id]={majorAppearance:!!(line?.bat?.g||line?.pit?.g),professionalActiveDays:activity?.professionalActiveDays??0,minorActiveDays:activity?.minorActiveDays??0,professionalInjuredDays:0,minorInjuredDays:0,minorDevelopmentDays:0,restrictedForRefusalDays:0,entireSeasonMajorList:registered[0]?.from===s.registration.opening&&registered.at(-1)?.through===s.registration.closing&&registered.every(row=>row.status==='active'||row.status==='majorIL')};
 }
 return facts;
}
export function liveUSWinterFacts(s:USSeason,personnel:USPersonnel,a:USLiveSeasonAdministration):Record<string,USLiveWinterFacts> {
 assertUSLiveSeasonAdministration(a,s);
 return Object.fromEntries(Object.values(personnel.players).filter(p=>(p.status==='active'||p.status==='freeAgent')&&p.proSince<=s.year).map(p=>[p.id,{lostDays:Math.max(...US_LEVELS.map(l=>s.lines[l][p.id]?.lost??0)),thirdSquadDays:a.activity[p.id]?.thirdDays??0}]));
}
/** Called after every competition has ended. Payroll's Rookie extended season is
 * intentionally longer than observed Rookie activity; its closing date must agree.
 * This does not advance the offseason clock. November transactions must be recorded
 * before December salary is settled, so this receipt is normally provisional. */
export function finalizeUSLiveAdministration(s:USSeason,personnel:USPersonnel,entries:EntryDates,a:USLiveSeasonAdministration,historical?:USHistoricalMinorPostseason) {
 const history=historical??s.historicalMinorPostseason;
 if(s.next!==s.schedule.length||!s.postseason?.champion||(s.clubs.length===30?!history?.completed:MINOR_LEVELS.some(level=>!s.minorPostseasons?.[level]?.champion)))throw new USRuleError('calendar');
 assertUSLiveSeasonAdministration(a,s);
 const calendars={...createUSPayrollClubCalendars(s,historical??s.historicalMinorPostseason),...s.foundingTraining?.calendars};
 for(const club of s.clubs)for(const level of US_LEVELS){
  const b=a.calendarDays[club.id+'|'+level],regular=usRegularActivityBounds(s).get(club.id+'|'+level)!;
  const expected=level==='MLB'?regular.through:calendars[club.id]!.minor.levels[level].paidSeasonClosing;
  if(!b||b.from!==regular.from||b.through!==expected||b.days!==Math.round((Date.parse(expected)-Date.parse(regular.from))/86400000)+1)throw new USRuleError('calendar');
 }
 return {careerFacts:liveUSCareerYearFacts(s,personnel,a),winterFacts:liveUSWinterFacts(s,personnel,a),payrollReceipt:settleUSPayroll(a.payroll,calendars)};
}
