/** Resumable 20-year source bootstrap followed by eleven full reference-calendar seasons.
 * No worker, DOM, wall clock or filesystem dependency. Decisions are supplied by the
 * production policy runtime; games and their checkpoint boundary are implemented here.
 */
import type {USClub} from './types';
import {USRuleError} from './types';
import {validateClubs} from './schedule';
import {validatePersonnel,type USPersonnel,type USDContract} from './personnel';
import {emptyUSAnnualContractBook,validateUSAnnualContractBook,type USAnnualContractBook} from './annual-contracts';
import type {USFirstEntryRecord} from './entry-record';
import {validISODate} from './calendar';
import type {USOrganization} from './player-supply';
import {createUSSeason,nextUSGame,advanceUSRegistration,type USSeason,type USScore} from './season';
import {historicalUSSchedule} from './historical-calendar';
import {prepareUSSeasonDate} from './season-calendar';
import {captureUSQualification,type USQualificationSnapshot} from './qualification';
import {autoSubmitUSPostseasonRosters,createUSMajorPostseason,nextUSMajorPostseasonGame,nextUSPostseasonFixture,checkUSMajorPostseason,type USMajorPostseason} from './postseason-flow';
import {createUSHistoricalMinorPostseason,refreshUSHistoricalMinorPostseason,nextHistoricalMinorFixture,autoSubmitUSHistoricalMinorPostseasonRosters,nextUSHistoricalMinorPostseasonGame,checkUSHistoricalMinorPostseason,type USHistoricalMinorPostseason} from './historical-minor-postseason';
import {historicalAffiliates} from './historical-affiliates';
import type {USAnnualResults} from './annual-results';
import {hasUSProfessionalExperience,type USCareerYearRecords} from './annual-career';
import type {USPayrollLedger,USPayrollReceipt} from './payroll-ledger';
import type {MinorLevel} from './types';
import {validateUSHistoricalBudgetBook} from './history-budget-runtime';
import {validateUSPayrollLedger} from './payroll-ledger';
import {validateUSPPIBook} from './prospect-career';

export type USHistoryStage='bootstrapSeed'|'bootstrapEstimate'|'bootstrapClose'|'recordedOpen'|'regular'|'postseason'|'recordedClose'|'complete';
export interface USHistoricalArchive {year:number;results:USAnnualResults;regular:USScore[];qualification:USQualificationSnapshot;postseason:USMajorPostseason;minorPostseason:USHistoricalMinorPostseason;payroll:USPayrollLedger;payrollReceipt:USPayrollReceipt;awards?:import('./award-career').USSeasonAwards}
export interface USHistoryActivity {professionalActiveDays:number;minorActiveDays:number}
export interface USHistoricalAdministrativeDecision {
 year:number;id:string;clubId:string;kind:'initialMinorRenewal'|'unclaimedOutright'|'outrightConsent'|'optionConsent';
 basis:'fictional-history-F1';optionYearsUsed?:number;
}
export interface USHistoryCheckpoint {
 version:1;seed:string;foundingYear:number;clubs:USClub[];year:number;stage:USHistoryStage;
 /** The immutable adopted policy revision used by the runtime. */
 policyKey:string;
 personnel:USPersonnel;entries:Record<string,USFirstEntryRecord>;organizations:Record<string,USOrganization>;
 annualBook:USAnnualContractBook;archives:USHistoricalArchive[];
 /** No actual registration is fabricated for these quick bootstrap professional years. */
 bootstrapProfessionalEstimates:Record<string,number[]>;
 /** Actual recorded option, list and full-professional-season facts. No bootstrap zeros. */
 administration:Record<number,USCareerYearRecords>;
 /** A2 opening active roster, independent of September's temporary 28-man squad. */
 fixedOpeningRosters:Record<string,string[]>;
 administrativeDecisions:USHistoricalAdministrativeDecision[];
 season?:USSeason;activity:Record<string,USHistoryActivity>;activityThrough:string|null;
 minorPostseason?:USHistoricalMinorPostseason;
 payroll?:USPayrollLedger;
 payrollReceipt?:USPayrollReceipt;
 /** Original minor contract before an end-of-year major selection or annual renewal. */
 entryPayBeforeRoster:Record<number,Record<string,{contract:USDContract;level:MinorLevel}>>;
 /** Counts committed games, including historical major postseason games. */
 processedGames:number;
 budget?:import('./history-budget-runtime').USHistoricalBudgetBook;
 openingPayroll?:USPayrollLedger;
 closingAwards?:import('./award-career').USSeasonAwards;
 prospects?:import('./prospect-career').USPPIBook;
}
export interface USHistoryProgress {stage:USHistoryStage;year:number;foundingYear:number;completedBootstrapYears:number;completedRecordedYears:number;completedGames:number;seasonGames:number;seasonTotal:number}
export interface USHistoryRuntime {
 policyKey:string;
 seed(checkpoint:USHistoryCheckpoint):void;
 estimate(checkpoint:USHistoryCheckpoint):void;
 closeBootstrap(checkpoint:USHistoryCheckpoint):void;
 openRecorded(checkpoint:USHistoryCheckpoint):void;
 prepareSeason?(checkpoint:USHistoryCheckpoint):void;
 /** Called before each new fixture date, before roster changes, to observe real activity. */
 beforeDate(checkpoint:USHistoryCheckpoint,date:string):void;
 /** Must return the archived actual result rows and finish annual contracts/development. */
 closeRecorded(checkpoint:USHistoryCheckpoint):USAnnualResults;
}
export function usHistoryYears(foundingYear:number){
 if(!Number.isSafeInteger(foundingYear)||foundingYear<32||foundingYear>9999)throw new USRuleError('calendar');
 return {bootstrapFrom:foundingYear-31,bootstrapThrough:foundingYear-12,recordedFrom:foundingYear-11,recordedThrough:foundingYear-1};
}
export function createUSHistoryCheckpoint(input:{seed:string;foundingYear:number;clubs:USClub[];policyKey:string}):USHistoryCheckpoint {
 const years=usHistoryYears(input.foundingYear);validateClubs(input.clubs,'historical30');if(!input.seed||!input.policyKey)throw new USRuleError('clubs');
 const rights=Object.fromEntries(input.clubs.map(c=>[c.id,[] as string[]]));
 return {version:1,...input,clubs:structuredClone(input.clubs),year:years.bootstrapFrom,stage:'bootstrapSeed',personnel:{players:{},identities:{},careers:{},contracts:{},rights,reserve40:structuredClone(rights)},entries:{},organizations:{},annualBook:emptyUSAnnualContractBook(),archives:[],bootstrapProfessionalEstimates:{},administration:{},fixedOpeningRosters:{},administrativeDecisions:[],entryPayBeforeRoster:{},activity:{},activityThrough:null,processedGames:0};
}
export function usHistoryProgress(s:USHistoryCheckpoint):USHistoryProgress {
 const years=usHistoryYears(s.foundingYear);
 return {stage:s.stage,year:s.year,foundingYear:s.foundingYear,completedBootstrapYears:Math.max(0,Math.min(20,s.year-years.bootstrapFrom)),completedRecordedYears:s.archives.length,completedGames:s.processedGames,seasonGames:s.season?.next??0,seasonTotal:s.season?.schedule.length??0};
}

/** JSON destroys reference identity. Rebind only references, never regenerate fixtures,
 * names, stats, contracts or random choices while resuming a saved history.
 */
function rebind(s:USHistoryCheckpoint){if(s.season){s.season.players=s.personnel.players;s.season.organizations=s.organizations;s.season.reserve40=s.personnel.reserve40}}
const minorEndsCache=new WeakMap<USSeason,Set<string>>();
function minorLeagueCompletionGames(season:USSeason):Set<string> {
 let cached=minorEndsCache.get(season);if(cached)return cached;
 const affiliates=historicalAffiliates(),map=new Map(affiliates.map(a=>[a.club+'|'+a.level,a.league])),last=new Map<number,string>();
 for(const game of season.schedule)if(game.level!=='MLB'){const league=map.get(game.home+'|'+game.level);if(league===undefined)throw new USRuleError('clubs');last.set(league,game.id)}
 cached=new Set(last.values());minorEndsCache.set(season,cached);return cached;
}
function playMinor(s:USHistoryCheckpoint,runtime:USHistoryRuntime):void {
 const season=s.season!,minor=s.minorPostseason!,fixture=nextHistoricalMinorFixture(minor);if(!fixture)throw new USRuleError('calendar');
 runtime.beforeDate(s,fixture.date);autoSubmitUSHistoricalMinorPostseasonRosters(minor,season);
 const result=nextUSHistoricalMinorPostseasonGame(minor,season,0.5);if(!result)throw new USRuleError('calendar');
 Object.assign(season.arms,result.arms);Object.assign(season.rotation,result.rotation);s.processedGames++;
}

/** A failed annual policy must not leave an already-aged, half-renewed checkpoint.
 * Completed archives and immutable match totals are shared, mutable annual state copied.
 */
function annualTransaction<T>(s:USHistoryCheckpoint,apply:(draft:USHistoryCheckpoint)=>T):T {
 const draft:USHistoryCheckpoint={...s,personnel:structuredClone(s.personnel),entries:{...s.entries},organizations:structuredClone(s.organizations),annualBook:structuredClone(s.annualBook),bootstrapProfessionalEstimates:structuredClone(s.bootstrapProfessionalEstimates),fixedOpeningRosters:structuredClone(s.fixedOpeningRosters),administration:{...s.administration},administrativeDecisions:[...s.administrativeDecisions],entryPayBeforeRoster:{...s.entryPayBeforeRoster},...(s.payroll?{payroll:structuredClone(s.payroll)}:{}),...(s.season?{season:{...s.season}}:{})};
 if(s.budget)draft.budget=structuredClone(s.budget);
 if(s.openingPayroll)draft.openingPayroll=structuredClone(s.openingPayroll);
 if(s.prospects)draft.prospects=structuredClone(s.prospects);
 rebind(draft);const result=apply(draft);
 for(const key of ['openingPayroll','closingAwards'] as const)if(!(key in draft))delete s[key];
 Object.assign(s,draft);return result;
}

/** Expensive boundary check for load/save. The runner validates narrow transitions instead
 * of revalidating thousands of players and eleven schedules before every game.
 */
export function assertUSHistoryCheckpoint(s:USHistoryCheckpoint):void {
 if(!s||s.version!==1||!s.seed||!s.policyKey||!['bootstrapSeed','bootstrapEstimate','bootstrapClose','recordedOpen','regular','postseason','recordedClose','complete'].includes(s.stage)||!Number.isSafeInteger(s.processedGames)||s.processedGames<0)throw new USRuleError('calendar');
 const years=usHistoryYears(s.foundingYear);validateClubs(s.clubs,'historical30');validatePersonnel(s.personnel);validateUSAnnualContractBook(s.annualBook);
 if(s.budget)validateUSHistoricalBudgetBook(s.budget);
 if(s.prospects)validateUSPPIBook(s.prospects);
 if(s.openingPayroll){validateUSPayrollLedger(s.openingPayroll);if(![s.year,s.year+1].includes(s.openingPayroll.year))throw new USRuleError('calendar')}
 if(!Number.isSafeInteger(s.year)||s.year<years.bootstrapFrom||s.year>s.foundingYear||!Array.isArray(s.archives)||s.archives.length>11||s.archives.some((a,i)=>a.year!==years.recordedFrom+i)||s.stage==='complete'&&(s.year!==s.foundingYear||s.archives.length!==11))throw new USRuleError('calendar');
 if(s.archives.some(a=>a.regular.length!==historicalUSSchedule(a.year).length||!a.postseason.champion||!a.minorPostseason.completed||!a.payrollReceipt.complete||a.payrollReceipt.year!==a.year||a.payroll.through!==`${a.year}-12-31`||Object.keys(a.payrollReceipt.clubs).length!==30))throw new USRuleError('calendar');
 const games=s.archives.reduce((n,a)=>n+a.regular.length+a.postseason.scores.length+a.minorPostseason.scores.length,0)+(s.season?.scores.length??0)+(s.season?.postseason?.scores.length??0)+(s.minorPostseason?.scores.length??0);
 if(games!==s.processedGames)throw new USRuleError('calendar');
 const bootstrap=['bootstrapSeed','bootstrapEstimate','bootstrapClose'].includes(s.stage);
 if(bootstrap&&s.year>=years.recordedFrom||!bootstrap&&s.stage!=='complete'&&(s.year<years.recordedFrom||s.year>=s.foundingYear))throw new USRuleError('calendar');
 if(Object.keys(s.personnel.rights).sort().join('|')!==s.clubs.map(c=>c.id).sort().join('|'))throw new USRuleError('clubs');
 for(const [id,entry] of Object.entries(s.entries))if(!s.personnel.players[id]||!validISODate(entry.firstSignedOn)||entry.firstProfessionalYear!==Number(entry.firstSignedOn.slice(0,4))||entry.firstProfessionalYear!==s.personnel.players[id]!.proSince||entry.eligibility.assessedOn!==entry.firstSignedOn)throw new USRuleError('contract');
 for(const id of Object.values(s.personnel.rights).flat())if(!s.entries[id])throw new USRuleError('contract');
 for(const [id,years] of Object.entries(s.bootstrapProfessionalEstimates))if(!s.personnel.players[id]||!Array.isArray(years)||new Set(years).size!==years.length||years.some(y=>!Number.isSafeInteger(y)||y<=s.personnel.players[id]!.proSince||y>=s.foundingYear-11))throw new USRuleError('contract');
 if(!s.administration||!s.fixedOpeningRosters)throw new USRuleError('roster');
 for(const [year,records] of Object.entries(s.administration))for(const [id,row] of Object.entries(records))if(!s.personnel.players[id]||row.year!==Number(year)||row.year<years.recordedFrom||row.year>=s.year||!s.personnel.careers[id]!.service.some(r=>r.year===row.year&&r.basis==='recorded'&&r.days===row.majorServiceDays))throw new USRuleError('contract');
 const experience:Record<string,number[]>={};for(const rows of Object.values(s.administration))for(const [id,row] of Object.entries(rows))if(hasUSProfessionalExperience(row))(experience[id]??=[]).push(row.year);
 for(const [id,career] of Object.entries(s.personnel.careers))if(career.professionalExperienceSeasons!==undefined&&JSON.stringify(career.professionalExperienceSeasons)!==JSON.stringify((experience[id]??[]).sort((a,b)=>a-b)))throw new USRuleError('contract');
 for(const [club,ids] of Object.entries(s.fixedOpeningRosters))if(!s.personnel.rights[club]||ids.length!==26||new Set(ids).size!==26||ids.some(id=>!s.personnel.rights[club]!.includes(id)))throw new USRuleError('roster');
 if(!Array.isArray(s.administrativeDecisions)||s.administrativeDecisions.some(d=>!s.personnel.players[d.id]||!s.personnel.rights[d.clubId]||d.basis!=='fictional-history-F1'||!Number.isSafeInteger(d.year)||d.year<years.recordedFrom||d.year>s.foundingYear||!['initialMinorRenewal','unclaimedOutright','outrightConsent','optionConsent'].includes(d.kind)))throw new USRuleError('contract');
 if(s.activityThrough!==null&&(!validISODate(s.activityThrough)||Number(s.activityThrough.slice(0,4))!==s.year)||Object.values(s.activity).some(r=>!Number.isSafeInteger(r.professionalActiveDays)||r.professionalActiveDays<0||!Number.isSafeInteger(r.minorActiveDays)||r.minorActiveDays<0||r.minorActiveDays>r.professionalActiveDays))throw new USRuleError('calendar');
 const live=['regular','postseason','recordedClose'].includes(s.stage);
 if(live!==!!s.season||live!==!!s.minorPostseason||live!==!!s.payroll)throw new USRuleError('calendar');
 if(s.payroll&&(s.payroll.year!==s.year||s.payroll.opening!==`${s.year}-01-01`||s.payroll.closing!==`${s.year}-12-31`))throw new USRuleError('calendar');
 if(s.season){const season=s.season;
  if(season.year!==s.year||season.seed!==s.seed||!Number.isSafeInteger(season.next)||season.next<0||season.next>season.schedule.length||season.scores.length!==season.next||JSON.stringify(season.schedule)!==JSON.stringify(historicalUSSchedule(s.year)))throw new USRuleError('calendar');
  for(let i=0;i<season.next;i++){const g=season.schedule[i]!,r=season.scores[i]!;if(r.id!==g.id||r.home!==g.home||r.away!==g.away||r.date!==g.date||r.level!==g.level)throw new USRuleError('calendar')}
  if(s.stage!=='regular'&&season.next!==season.schedule.length)throw new USRuleError('calendar');
  rebind(s);if(season.postseason&&!checkUSMajorPostseason(season.postseason,season))throw new USRuleError('calendar');
  if(!checkUSHistoricalMinorPostseason(s.minorPostseason!,season))throw new USRuleError('calendar');
 }
}

/** A bounded step is safe to call in a worker or the main thread. Cancellation returns a
 * usable checkpoint after its last committed game; it never discards completed years.
 */
export async function advanceUSHistory(s:USHistoryCheckpoint,runtime:USHistoryRuntime,options:{maxGames?:number;maxStages?:number;signal?:AbortSignal;onProgress?:(progress:USHistoryProgress)=>void|Promise<void>}={}){
 if(runtime.policyKey!==s.policyKey)throw new USRuleError('contract');
 const maxGames=options.maxGames??64,maxStages=options.maxStages??1;
 if(!Number.isSafeInteger(maxGames)||maxGames<1||!Number.isSafeInteger(maxStages)||maxStages<1)throw new USRuleError('calendar');
 rebind(s);let games=0,stages=0;const years=usHistoryYears(s.foundingYear);
 while(s.stage!=='complete'&&games<maxGames&&stages<maxStages){
  if(options.signal?.aborted)return {status:'cancelled' as const,progress:usHistoryProgress(s)};
  const stage=s.stage;
  if(stage==='bootstrapSeed'){annualTransaction(s,runtime.seed);s.year++;s.stage='bootstrapEstimate'}
  else if(stage==='bootstrapEstimate'){annualTransaction(s,runtime.estimate);s.stage='bootstrapClose'}
  else if(stage==='bootstrapClose'){annualTransaction(s,runtime.closeBootstrap);s.year++;s.stage=s.year===years.recordedFrom?'recordedOpen':'bootstrapEstimate'}
  else if(stage==='recordedOpen'){
   annualTransaction(s,draft=>{
    runtime.openRecorded(draft);
    draft.season=createUSSeason({seed:draft.seed,year:draft.year,clubs:draft.clubs,players:draft.personnel.players,organizations:draft.organizations,reserve40:draft.personnel.reserve40,twoWayQualified:[],firstSignedOn:Object.fromEntries(Object.entries(draft.entries).map(([id,entry])=>[id,entry.firstSignedOn])),schedule:historicalUSSchedule(draft.year)});
    runtime.prepareSeason?.(draft);
   });
   s.minorPostseason=createUSHistoricalMinorPostseason(s.season!,{exhausted:'draw'});s.activity={};s.activityThrough=null;s.stage='regular';
  }else if(stage==='regular'){
   const season=s.season!,fixture=season.schedule[season.next],minor=nextHistoricalMinorFixture(s.minorPostseason!);
   if(minor&&(!fixture||minor.date<=fixture.date)){playMinor(s,runtime);games++}
   else if(fixture){
    runtime.beforeDate(s,fixture.date);prepareUSSeasonDate(season,fixture.date);nextUSGame(season,0.5);games++;s.processedGames++;
    if(minorLeagueCompletionGames(season).has(fixture.id)&&refreshUSHistoricalMinorPostseason(s.minorPostseason!,season).unresolved.length)throw new USRuleError('clubs');
   }
   if(season.next===season.schedule.length){
    advanceUSRegistration(season,season.registration.closing);captureUSQualification(season,`${s.year}-07-17`);
    if(!season.postseasonEligibility)throw new USRuleError('calendar');
    season.postseason=createUSMajorPostseason(season,season.postseasonEligibility);s.stage='postseason';
   }
  }else if(stage==='postseason'){
   const season=s.season!,post=season.postseason!,major=nextUSPostseasonFixture(post),minor=nextHistoricalMinorFixture(s.minorPostseason!);
   if(minor&&(!major||minor.date<=major.date)){playMinor(s,runtime);games++}
   else if(major){runtime.beforeDate(s,major.date);autoSubmitUSPostseasonRosters(post,season);if(nextUSMajorPostseasonGame(post,season,0.5)){games++;s.processedGames++}}
   if(post.champion&&s.minorPostseason!.completed)s.stage='recordedClose';
  }else if(stage==='recordedClose'){
   const season=s.season!;if(!season.postseason?.champion||!season.qualification)throw new USRuleError('calendar');
   const results=annualTransaction(s,runtime.closeRecorded);
   if(!s.payrollReceipt?.complete)throw new USRuleError('contract');
   s.archives.push({year:s.year,results,regular:season.scores,qualification:season.qualification,postseason:season.postseason,minorPostseason:s.minorPostseason!,payroll:s.payroll!,payrollReceipt:s.payrollReceipt,...(s.closingAwards?{awards:s.closingAwards}:{})});
   delete s.closingAwards;
   delete s.season;delete s.minorPostseason;delete s.payroll;delete s.payrollReceipt;s.activity={};s.activityThrough=null;s.year++;s.stage=s.year===s.foundingYear?'complete':'recordedOpen';
  }
  if(stage!==s.stage||stage!=='regular'&&stage!=='postseason')stages++;
  await options.onProgress?.(usHistoryProgress(s));
 }
 return {status:s.stage==='complete'?'complete' as const:'running' as const,progress:usHistoryProgress(s)};
}
