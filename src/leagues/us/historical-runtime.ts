/** Production H1/G1 budget-competition initializer. Entry dates, real calendars and source
 * abilities are preserved; missing roster-consent policy remains an explicit caller.
 */
import {currentValue,isPitcher,keepValue} from '../../league/players';
import {captureBootstrapSeason,serviceTotal} from './service-history';
import {historicalDevelopmentAdditions,assignHistoricalOrganization} from './historical-supply';
import {developUSWinter,sourceUSGrowthScale,type USWinterPlayerFacts} from './historical-development';
import {firstUSMinorTerm,creditUSMinorContractTerms} from './annual-contracts';
import {autoRenewUSHistoricalContracts} from './historical-contracts';
import {MINOR_WEEKLY_USD_2026} from './minor-contracts';
import {selectedMajorContract,validatePersonnel} from './personnel';
import {finalizeUSCareerYear,type USCareerYearFacts} from './annual-career';
import {archiveUSAnnualResults} from './annual-results';
import {addCalendarDays} from './calendar';
import {US_LEVELS} from './player-supply';
import {prepareUSSeasonDate} from './season-calendar';
import type {USSeason} from './season';
import {USRuleError} from './types';
import type {USHistoryCheckpoint,USHistoryRuntime} from './historical-initializer';
import {createUSPayrollLedger,payrollAssignment,recordUSPayrollDay,recordUSPreRosterContractPay,settleUSPayroll,type USPayrollAssignment} from './payroll-ledger';
import {createUSPayrollClubCalendars} from './payroll-calendars';
import {recordUSPayrollContractEvidence} from './payroll-contract-evidence';
import {usClubActiveOn} from './live-season-administration';
import {initializeUSHistoricalBudget,recordUSHistoricalOwnership,settleUSHistoricalForecast,runUSHistoricalBudgetWinter} from './history-budget-runtime';
import {emptyUSAnnualContractBook} from './annual-contracts';
import {createUSWinterPayroll,observeUSWinterPayrollBefore} from './winter-payroll';
import {historicalUSCBT,settleUSHistoricalActualFinance} from './historical-finance';
import {closeUSSeasonAwards} from './award-career';
import {recordUSLiveCompensation,recordUSWinterOnlyCompensation,type USLiveCompensationFacts} from './live-compensation';
import {emptyUSPPIBook,prepareUSProspectSeason,closeUSProspectSeason} from './prospect-career';
import {reconcileUSHistoricalReserve,fillUSHistoricalMajorVacancies} from './historical-roster-capacity';

export const US_HISTORY_POLICY_KEY='H1-G1-budgetA-C4-R95-Q1-S15-F1-WA1-v4';
export interface USHistoryRuntimePolicy {
 bootstrapProfessionalSeasons:'unknown';
 /** Actual option/consent/waiver policy must be chosen, not inferred from a name. */
 openingRoster:(checkpoint:USHistoryCheckpoint,selectionYear?:number,selectionDate?:string)=>void;
 /** Diagnostic observer only; it cannot change the game checkpoint. */
 onDiagnostic?:(event:{year:number;phase:string;date?:string})=>void;
}
function weekly(s:USHistoryCheckpoint):Record<string,number>{
 const rows:Record<string,number>={};for(const org of Object.values(s.organizations))for(const level of US_LEVELS)for(const id of org[level])rows[id]=MINOR_WEEKLY_USD_2026[level==='MLB'?'AAA':level];return rows;
}
/** F1 is a clearly labelled synthetic history decision. Earlier unrecorded professional
 * and option years remain unknown and do not become fabricated zero-service seasons. */
function optionHistory(s:USHistoryCheckpoint,id:string){
 const used=Object.values(s.administration).filter(rows=>rows[id]?.optionYearUsed).length;
 const full=s.personnel.careers[id]!.professionalSeasons.length;
 const allProfessionalYearsKnown=s.personnel.players[id]!.proSince>=s.foundingYear-11;
 return {used,allowance:allProfessionalYearsKnown&&full<5?4:3};
}
function decision(s:USHistoryCheckpoint,id:string,kind:USHistoryCheckpoint['administrativeDecisions'][number]['kind'],year=s.year+1,optionYearsUsed?:number){
 if(!s.administrativeDecisions.some(d=>d.id===id&&d.year===year&&d.kind===kind))s.administrativeDecisions.push({year,id,clubId:s.personnel.players[id]!.teamId!,kind,basis:'fictional-history-F1',...(optionYearsUsed===undefined?{}:{optionYearsUsed})});
}
function resolveHistoricalOptions(s:USHistoryCheckpoint,clubId:string,active:readonly string[]):void {
 if(s.year<s.foundingYear-11)return;
 const forty=s.personnel.reserve40[clubId]!;
 for(const id of [...forty])if(!active.includes(id)){
  const options=optionHistory(s,id),service=serviceTotal(s.personnel.careers[id]!.service).total;
  if(options.used>=options.allowance){
   s.personnel.reserve40[clubId]=s.personnel.reserve40[clubId]!.filter(p=>p!==id);
   decision(s,id,'unclaimedOutright',s.year+1,options.used);
   // Explicit F1 acceptance, including a veteran's salary/assignment rights.
   decision(s,id,'outrightConsent',s.year+1,options.used);
  }else if(service>=5*172)decision(s,id,'optionConsent',s.year+1,options.used);
 }
}
/** Fill the exact H1 vacancies and retain every incumbent, including source AI conversions. */
export function replenishUSHistoricalPlayers(s:USHistoryCheckpoint):void {
 for(const club of s.clubs){
  const ids=s.personnel.rights[club.id]!,owned=ids.map(id=>s.personnel.players[id]!);
  const recruits=historicalDevelopmentAdditions(s.seed,s.year,club.id,owned);
  for(const x of recruits){const {player,identity,entry}=x;
   if(s.personnel.players[player.id]||s.entries[player.id])throw new USRuleError('roster');
   player.status='active';player.teamId=club.id;s.personnel.players[player.id]=player;s.personnel.identities[player.id]=identity;s.entries[player.id]=entry;
   s.personnel.careers[player.id]={signedAge:entry.signedAge,professionalSeasons:[],professionalExperienceSeasons:[],majorContractStartYears:[],service:[{year:s.year,days:0,basis:s.year<s.foundingYear-11?'bootstrapEstimate':'recorded'}],hasMajorExperience:false,continuousClubSince:s.year};
   ids.push(player.id);s.annualBook.minorTerms[player.id]=firstUSMinorTerm(player.birthday,entry.firstSignedOn);
   if(s.administration[s.year])s.administration[s.year]![player.id]={year:s.year,majorAppearance:false,professionalActiveDays:0,professionalInjuredDays:0,minorActiveDays:0,minorInjuredDays:0,minorDevelopmentDays:0,restrictedForRefusalDays:0,entireSeasonMajorList:false,majorServiceDays:0,majorListDays:0,optionedDays:0,optionYearUsed:false,fullProfessionalSeason:false,minorContractSeason:false};
  }
  // This temporary complete assignment supplies each entrant's actual contract scale.
  // The explicit opening-roster policy subsequently handles major-list eligibility.
  const org=assignHistoricalOrganization(ids.map(id=>s.personnel.players[id]!));s.organizations[club.id]=org;
  for(const x of recruits){const level=US_LEVELS.find(l=>org[l].includes(x.player.id))!;
   s.personnel.contracts[x.player.id]={clubId:club.id,kind:'minor',signedYear:s.year,majorSalaryGuaranteed:false,signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false,salaries:[{year:s.year,majorUSD:780000,minorWeeklyUSD:MINOR_WEEKLY_USD_2026[level==='MLB'?'AAA':level]}]};
   if(s.year>=s.foundingYear-11)(s.entryPayBeforeRoster[s.year]??={})[x.player.id]={contract:structuredClone(s.personnel.contracts[x.player.id]!),level:level==='MLB'?'AAA':level};
  }
 }
}

/** Preserve reserve incumbents where possible. Budget-A market acquisitions can
 * otherwise fill all forty places with no September reserve of one role. */
export function retainUSHistoricalReserve(s:USHistoryCheckpoint,selectionYear=s.year,selectionDate?:string):void {
 for(const club of s.clubs){const ids=s.personnel.rights[club.id]!,forty=s.personnel.reserve40[club.id]!;
  if(forty.some(id=>!ids.includes(id)))throw new USRuleError('roster');
  const order=(a:string,b:string)=>currentValue(s.personnel.players[b]!)-currentValue(s.personnel.players[a]!)||a.localeCompare(b,'en');
  // Include a viable active squad in the first ever selection, then use original public grades.
  if(!forty.length)forty.push(...s.organizations[club.id]!.MLB);
  const pool=ids.filter(id=>!forty.includes(id)).filter(id=>s.year<s.foundingYear-11||optionHistory(s,id).used<optionHistory(s,id).allowance).sort(order);
  // Guarantee a pitcher and a position player outside the opening 26 for September.
  const active=s.organizations[club.id]!.MLB;
  for(const pitching of [true,false])if(!forty.some(id=>!active.includes(id)&&isPitcher(s.personnel.players[id]!)===pitching)){
   const id=pool.find(id=>!forty.includes(id)&&isPitcher(s.personnel.players[id]!)===pitching);if(!id)throw new USRuleError('roster');
   if(forty.length===40){
    const out=forty.filter(p=>!active.includes(p)&&isPitcher(s.personnel.players[p]!)!==pitching).sort((a,b)=>keepValue(s.personnel.players[a]!,s.year+1)-keepValue(s.personnel.players[b]!,s.year+1)||a.localeCompare(b,'en'))[0];
    if(!out)throw new USRuleError('roster');forty.splice(forty.indexOf(out),1);
    // The fast bootstrap stores only its chosen list. F1 consent/waiver facts
    // begin at the observed-history boundary, never fabricated for fast years.
    if(s.year+1>=s.foundingYear-11){decision(s,out,'unclaimedOutright');decision(s,out,'outrightConsent')}
   }
   forty.push(id);
  }
  forty.push(...pool.filter(id=>!forty.includes(id)).slice(0,40-forty.length));
  for(const id of forty){const contract=s.personnel.contracts[id]!,career=s.personnel.careers[id]!;
   if(contract.kind==='minor'){
    const selected=selectedMajorContract(contract,career,selectionYear,selectionDate);s.personnel.contracts[id]=selected.contract;s.personnel.careers[id]=selected.career;delete s.annualBook.minorTerms[id];
   }
  }
  s.organizations[club.id]=assignHistoricalOrganization(ids.map(id=>s.personnel.players[id]!),new Set(forty),s.fixedOpeningRosters[club.id]);
 }
 validatePersonnel(s.personnel);
}

/** A2 keeps the original opening 26 and reserve list; only genuine retirements make
 * vacancies. September recalls never overwrite this saved opening roster.
 */
export function maintainUSHistoricalFixedRoster(s:USHistoryCheckpoint,selectionYear=s.year,selectionDate?:string):void {
 for(const club of s.clubs){
  const ids=s.personnel.rights[club.id]!,owned=new Set(ids),forty=s.personnel.reserve40[club.id]!;
  let fixed=(s.fixedOpeningRosters[club.id]??s.organizations[club.id]!.MLB).filter(id=>owned.has(id));
  const order=(a:string,b:string)=>currentValue(s.personnel.players[b]!)-currentValue(s.personnel.players[a]!)||a.localeCompare(b,'en');
  const candidates=[...forty.filter(id=>!fixed.includes(id)).sort(order),...ids.filter(id=>!forty.includes(id)&&!fixed.includes(id)).sort(order)];
  fixed=fillUSHistoricalMajorVacancies(fixed,candidates,s.personnel.players,ids);
  const reconciled=reconcileUSHistoricalReserve(forty,fixed,(a,b)=>keepValue(s.personnel.players[a]!,selectionYear)-keepValue(s.personnel.players[b]!,selectionYear)||a.localeCompare(b,'en'));
  s.personnel.reserve40[club.id]=reconciled.reserve;
  if(selectionYear>=s.foundingYear-11)for(const id of reconciled.outrighted){decision(s,id,'unclaimedOutright',selectionYear);decision(s,id,'outrightConsent',selectionYear)}
  s.fixedOpeningRosters[club.id]=fixed;resolveHistoricalOptions(s,club.id,fixed);
  s.organizations[club.id]=assignHistoricalOrganization(ids.map(id=>s.personnel.players[id]!),new Set([...s.personnel.reserve40[club.id]!,...fixed]),fixed);
 }
 // The retained reserve helper fills only real vacancies; preserve fixed active IDs after it.
 retainUSHistoricalReserve(s,selectionYear,selectionDate);
 for(const club of s.clubs)s.organizations[club.id]=assignHistoricalOrganization(s.personnel.rights[club.id]!.map(id=>s.personnel.players[id]!),new Set(s.personnel.reserve40[club.id]),s.fixedOpeningRosters[club.id]);
}
function commitWinter(s:USHistoryCheckpoint,knownRecords:boolean):void {
 const facts:Record<string,USWinterPlayerFacts>={};
 for(const player of Object.values(s.personnel.players))if(player.status==='active'||knownRecords&&player.status==='freeAgent'){const id=player.id;facts[id]={lostDays:knownRecords?Math.max(...US_LEVELS.map(l=>s.season!.lines[l][id]?.lost??0)):0,growthScale:knownRecords?sourceUSGrowthScale(player,s.year,s.season!.lines,0):1};}
 const next=developUSWinter(s.seed,s.year,s.personnel.players,facts,knownRecords),retired=new Set(next.retired);s.personnel.players=next.players;
 for(const club of s.clubs){s.personnel.rights[club.id]=s.personnel.rights[club.id]!.filter(id=>!retired.has(id));s.personnel.reserve40[club.id]=s.personnel.reserve40[club.id]!.filter(id=>!retired.has(id))}
 for(const id of retired){delete s.personnel.contracts[id];delete s.annualBook.minorTerms[id]}
}
function renew(s:USHistoryCheckpoint,actualFacts?:Parameters<typeof autoRenewUSHistoricalContracts>[4]):void {const next=autoRenewUSHistoricalContracts(s.personnel,s.annualBook,s.year,weekly(s),actualFacts);s.personnel=next.personnel;s.annualBook=next.book}

/** Post-market H1 additions are first-year controlled players, not another FA
 * market. Renew only these new UPCs; never apply the annual batch twice. */
function renewNewHistoricalEntrants(s:USHistoryCheckpoint,ids:string[],actualFacts?:Record<string,USLiveCompensationFacts>):void {
 if(!ids.length)return;const select=<T>(rows:Record<string,T>)=>Object.fromEntries(ids.filter(id=>Object.hasOwn(rows,id)).map(id=>[id,rows[id]!])) as Record<string,T>;
 const part={players:select(s.personnel.players),identities:select(s.personnel.identities),careers:select(s.personnel.careers),contracts:select(s.personnel.contracts),rights:Object.fromEntries(s.clubs.map(c=>[c.id,s.personnel.rights[c.id]!.filter(id=>ids.includes(id))])),reserve40:Object.fromEntries(s.clubs.map(c=>[c.id,s.personnel.reserve40[c.id]!.filter(id=>ids.includes(id))]))};
 const book={...emptyUSAnnualContractBook(),minorTerms:select(s.annualBook.minorTerms)};
 const renewed=autoRenewUSHistoricalContracts(part,book,s.year,weekly(s),actualFacts?select(actualFacts):undefined);
 for(const key of ['players','careers','contracts'] as const)Object.assign(s.personnel[key],renewed.personnel[key]);
 Object.assign(s.annualBook.compensation,renewed.book.compensation);Object.assign(s.annualBook.minorTerms,renewed.book.minorTerms);
}

function activityDay(s:USHistoryCheckpoint,date:string):void {
 const season=s.season!;
 for(const club of s.clubs)for(const level of US_LEVELS){if(!usClubActiveOn(season,club.id,level,date,s.minorPostseason))continue;
  for(const id of s.organizations[club.id]![level]){if(date<s.entries[id]!.firstSignedOn)continue;const row=s.activity[id]??={professionalActiveDays:0,minorActiveDays:0};row.professionalActiveDays++;if(level!=='MLB')row.minorActiveDays++}
 }
 s.activityThrough=date;
 recordUSHistoricalPayrollThrough(s,date);
}
/** Salary employment is separate from actual roster activity and service. T0 settles
 * camp/offseason eligibility later using its explicit calendar, not fictional games.
 */
export function recordUSHistoricalPayrollThrough(s:USHistoryCheckpoint,date:string):void {
 const ledger=s.payroll!;if(ledger.through===date)return;if(ledger.through&&date<ledger.through)throw new USRuleError('calendar');
 const assignments:Record<string,USPayrollAssignment>={};
 for(const org of Object.values(s.organizations))for(const level of US_LEVELS)for(const id of org[level])assignments[id]=payrollAssignment(s.personnel.contracts[id]!,s.year,s.entries[id]!.firstSignedOn,level,'active');
 const observedFrom=ledger.through?addCalendarDays(ledger.through,1):ledger.opening;
 for(let day=observedFrom;day<=date;day=addCalendarDays(day,1))recordUSPayrollDay(ledger,day,assignments);
 recordUSPayrollContractEvidence(ledger,observedFrom,date,s.personnel.contracts);
}
/** Off days use their incumbent roster, September 1 uses its newly recalled roster. */
export function recordUSHistoricalActivityThrough(s:USHistoryCheckpoint,date:string):void {
 if(s.activityThrough&&date<s.activityThrough)throw new USRuleError('calendar');if(s.activityThrough===date)return;
 const first=s.season!.schedule[0]!.date;
 for(let day=s.activityThrough?addCalendarDays(s.activityThrough,1):first;day<date;day=addCalendarDays(day,1)){prepareUSSeasonDate(s.season!,day);activityDay(s,day)}
 prepareUSSeasonDate(s.season!,date);activityDay(s,date);
}

export function createUSHistoricalRuntime(policy:USHistoryRuntimePolicy):USHistoryRuntime {
 if(policy.bootstrapProfessionalSeasons!=='unknown'||typeof policy.openingRoster!=='function')throw new USRuleError('contract');
 return {policyKey:US_HISTORY_POLICY_KEY,
  seed(s){initializeUSHistoricalBudget(s);replenishUSHistoricalPlayers(s);policy.openingRoster(s);recordUSHistoricalOwnership(s,`${s.year}-11-08`);settleUSHistoricalForecast(s);renew(s)},
  estimate(s){
   const histories=Object.fromEntries(Object.entries(s.personnel.careers).map(([id,c])=>[id,c.service]));
   for(const club of s.clubs){const ranked=[...s.personnel.rights[club.id]!].sort((a,b)=>currentValue(s.personnel.players[b]!)-currentValue(s.personnel.players[a]!)||a.localeCompare(b,'en'));captureBootstrapSeason(s.year,ranked,histories)}
   for(const id of Object.values(s.personnel.rights).flat()){
    const career=s.personnel.careers[id]!;career.service=histories[id]!;
    // A2 explicitly declines estimated full-professional years and minor-term credit.
    // Preserve absence as unknown; only the accepted major service estimate is added.
   }
   // Unattached players are observed without a contract throughout this quick
   // season. Persist zero estimated service rather than leave a misleading gap.
   for(const p of Object.values(s.personnel.players))if(p.status==='freeAgent'&&!s.personnel.careers[p.id]!.service.some(h=>h.year===s.year))s.personnel.careers[p.id]!.service.push({year:s.year,days:0,basis:'bootstrapEstimate'});
  },
  closeBootstrap(s){
   settleUSHistoricalForecast(s);commitWinter(s,false);runUSHistoricalBudgetWinter(s);
   const before=new Set(Object.keys(s.personnel.players));replenishUSHistoricalPlayers(s);
   if(s.openingPayroll?.through)for(const [id,c] of Object.entries(s.personnel.contracts))if(!before.has(id)){
    const level=US_LEVELS.find(l=>s.organizations[c.clubId]![l].includes(id))!,minorLevel=level==='MLB'?'AAA':level;
    const next={...c,salaries:[{...c.salaries[0]!,year:s.year+1}]};
    recordUSPreRosterContractPay(s.openingPayroll,id,payrollAssignment(next,s.year+1,s.entries[id]!.firstSignedOn,minorLevel,'active'),s.openingPayroll.through);
   }
   renewNewHistoricalEntrants(s,Object.keys(s.personnel.players).filter(id=>!before.has(id)));
   policy.openingRoster(s,s.year+1,s.year>=s.foundingYear-12?s.budget!.winters.at(-1)!.calendar.marketCloses:undefined);
   recordUSHistoricalOwnership(s,s.budget!.winters.at(-1)!.calendar.marketCloses);
  },
  openRecorded(s){
   if(s.year===s.foundingYear-11){
    // The adopted F1 boundary renews by agreement. It does not invent whether the old
    // first minor term expired during the twenty unrecorded seasons.
    for(const [id,contract] of Object.entries(s.personnel.contracts))if(contract.kind==='minor'){
     const row=contract.salaries.find(row=>row.year===s.year);if(!row)throw new USRuleError('contract');
     s.personnel.contracts[id]={...contract,signedYear:s.year,salaries:[{...row}]};
     s.annualBook.minorTerms[id]={startYear:s.year,signedOn:null,first:false,seasons:1,creditedYears:[]};decision(s,id,'initialMinorRenewal',s.year);
    }
   }
   validatePersonnel(s.personnel);
   s.payroll=s.openingPayroll??createUSPayrollLedger(s.year);delete s.openingPayroll;
   if(s.payroll.year!==s.year)throw new USRuleError('calendar');
  },
  beforeDate:recordUSHistoricalActivityThrough,
  prepareSeason(s){
   s.prospects??=emptyUSPPIBook(s.year);
   s.season!.prospectRanking=prepareUSProspectSeason({seed:s.seed,year:s.year,openingDate:s.season!.registration.opening,personnel:s.personnel,entries:s.entries,administration:s.administration,book:s.prospects});
  },
  closeRecorded(s){
   const report=(phase:string,date?:string)=>policy.onDiagnostic?.({year:s.year,phase,...(date?{date}:{})});report('service');
   const season=s.season!,facts:Record<string,USCareerYearFacts>={};
   const ended=season.postseason!.scores.at(-1)!.date;
   recordUSHistoricalPayrollThrough(s,ended);
   for(const id of Object.values(s.personnel.rights).flat()){
    const line=season.lines.MLB[id],activity=s.activity[id]??{professionalActiveDays:0,minorActiveDays:0};
    const majorOnly=season.registration.players[id]?.every(row=>row.status==='active'||row.status==='majorIL')??false;
    facts[id]={majorAppearance:!!(line?.bat?.g||line?.pit?.g),...activity,professionalInjuredDays:0,minorInjuredDays:0,minorDevelopmentDays:0,restrictedForRefusalDays:0,entireSeasonMajorList:majorOnly};
   }
   const closed=finalizeUSCareerYear(s.personnel,season.registration,facts);s.personnel=closed.personnel;s.annualBook=creditUSMinorContractTerms(s.annualBook,closed.records);s.administration[s.year]=closed.records;
   // Unattached throughout this recorded season: real zero service, no games,
   // option credit or invented minor contract season.
   for(const p of Object.values(s.personnel.players))if(p.status==='freeAgent'&&!s.personnel.careers[p.id]!.service.some(h=>h.year===s.year))s.personnel.careers[p.id]!.service.push({year:s.year,days:0,basis:'recorded'});
   const result=archiveUSAnnualResults(s.personnel,s.year,season.lines,closed.records);s.personnel=result.personnel;
   report('awards');
   s.closingAwards=closeUSSeasonAwards(season,s.personnel,s.administration,result.archive);
   recordUSHistoricalOwnership(s,ended);
   const prospects=closeUSProspectSeason({season,personnel:s.personnel,annualBook:s.annualBook,book:s.prospects!,ownership:s.budget!.ownership,awards:s.closingAwards,results:result.archive});
   s.personnel=prospects.personnel;s.prospects=prospects.book;
   for(const [id,line] of Object.entries(season.postseason!.lines)){const p=s.personnel.players[id]!;if(line.bat||line.pit)(p.post??=[]).push({year:s.year,teamId:line.teamId,bat:line.bat,pit:line.pit})}
   const closing=structuredClone(s.personnel),calendars=createUSPayrollClubCalendars(season,s.minorPostseason),partial=settleUSPayroll(s.payroll!,calendars);
   const actualFacts=Object.fromEntries(Object.entries(closing.contracts).map(([id,c])=>{const pay=partial.players[id];if(!pay)throw new USRuleError('contract');return [id,{actualBaseballEarningsUSD:pay.majorUSD+pay.minorSplitUSD+pay.minorT0USD,salaryDeductionsRestoredUSD:0,provisional:c.kind==='minor'}]}));
   const cbt=historicalUSCBT(s,closing,partial);let winterPay=createUSWinterPayroll(s.payroll!);
   report('growth');
   commitWinter(s,true);
   runUSHistoricalBudgetWinter(s,{worldSeriesEndedOn:ended,actualCompensation:actualFacts,cbt,onDiagnostic:report,observeBefore:(date,personnel,session)=>{
    const placements:Record<string,import('./player-supply').USLevel|'Reserve'>={};
    for(const [club,ids] of Object.entries(personnel.rights))for(const id of ids){
     const signed=session.minorMarket?.talks[id]?.signed;
     const oldLevel=US_LEVELS.find(l=>s.organizations[club]?.[l].includes(id));
     placements[id]=signed?.clubId===club?signed.offer.level:oldLevel??'AAA';
    }
    winterPay=observeUSWinterPayrollBefore(winterPay,{transactionDate:date,personnel,entries:s.entries,organizations:s.organizations,placements});
   }});
   const before=new Set(Object.keys(s.personnel.players));replenishUSHistoricalPlayers(s);
   report('payroll');
   const newIds=Object.keys(s.personnel.players).filter(id=>!before.has(id));
   s.payroll=winterPay.ledgers[s.year]!;s.openingPayroll=winterPay.ledgers[s.year+1];
   if(!s.openingPayroll?.through)throw new USRuleError('calendar');
   for(const id of newIds){
    const entry=s.entryPayBeforeRoster[s.year]![id]!;
    recordUSPreRosterContractPay(s.payroll,id,payrollAssignment(entry.contract,s.year,s.entries[id]!.firstSignedOn,entry.level,'active'),`${s.year}-12-31`);
    const nextContract={...entry.contract,salaries:[{...entry.contract.salaries[0]!,year:s.year+1}]};
    recordUSPreRosterContractPay(s.openingPayroll,id,payrollAssignment(nextContract,s.year+1,s.entries[id]!.firstSignedOn,entry.level,'active'),s.openingPayroll.through);
   }
   s.payrollReceipt=settleUSPayroll(s.payroll,calendars);
   const completeFacts=Object.fromEntries(Object.entries(s.payrollReceipt.players).map(([id,pay])=>[id,{actualBaseballEarningsUSD:pay.majorUSD+pay.minorSplitUSD+pay.minorT0USD,salaryDeductionsRestoredUSD:0}]));
   s.annualBook=recordUSLiveCompensation(closing,s.annualBook,s.year,completeFacts);
   s.annualBook=recordUSWinterOnlyCompensation(s.annualBook,s.payroll,s.payrollReceipt);
   renewNewHistoricalEntrants(s,newIds,completeFacts);
   policy.openingRoster(s,s.year+1,s.budget!.winters.at(-1)!.calendar.marketCloses);
   recordUSHistoricalOwnership(s,s.budget!.winters.at(-1)!.calendar.marketCloses);
   settleUSHistoricalActualFinance(s,cbt);
   report('complete');
   return result.archive;
  },
 };
}
