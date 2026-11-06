/** D18/R1/E1 production transition. Ability generation is the source generator;
 * entry, contracts and the opening calendar commit together or not at all. */
import {isPitcher} from '../../league/players';
import {MINOR_LEVELS,USRuleError} from './types';
import {createUSSeason,type USSeasonGame} from './season';
import {usSeasonData,type USGameState,type USProgressionRecords} from './state';
import {developmentClass,US_LEVELS,type USOrganization} from './player-supply';
import {finishExpansionRosters,type DevelopmentSigning} from './expansion-rosters';
import {prepareUSFirstEntry,type USFirstEntryRecord} from './entry-record';
import {createUSIdentity} from './identity';
import {MINOR_WEEKLY_USD_2026} from './minor-contracts';
import {MAJOR_MINIMUM_USD_2026} from './contracts';
import {firstUSMinorTerm,validateUSAnnualContractBook} from './annual-contracts';
import {validatePersonnel,type USPersonnel} from './personnel';
import {historicalUSSchedule} from './historical-calendar';
import {majorSchedule,minorSchedule,validateClubs} from './schedule';
import {dateSchedule,validISODate,type USCalendarPlan} from './calendar';
import type {USExpansionSession} from './expansion-session';

export interface USExpansionCompletion {
 version:1;completedOn:string;openingYear:number;firstMajorYear:number;
 session:USExpansionSession;additions:Record<string,string[]>;
}
type ExpandedState=Extract<USGameState,{phase:'expansion'}>;
type OpeningState=Extract<USGameState,{phase:'preparation'|'regular'}>;
type SetupContext=Pick<USGameState,'seed'|'clubs'|'setup'>;
const firstMajorYear=(s:SetupContext)=>s.setup.foundingYear+(s.setup.entry==='afterMinors'?2:1);
function shifted(plan:USCalendarPlan,year:number):USCalendarPlan {
 const shift=(date:string)=>`${year}${date.slice(4)}`;
 const result={opening:shift(plan.opening),closing:shift(plan.closing),excluded:plan.excluded.map(shift)};
 if([result.opening,result.closing,...result.excluded].some(d=>!validISODate(d)))throw new USRuleError('calendar');return result;
}
/** The user's edited D1 month/day plan is retained. E1's incumbents use the
 * documented thirty-team major template while all five affiliates use M1. */
export function usExpansionOpeningSchedule(s:SetupContext,year:number,preparation:boolean):USSeasonGame[] {
 validateClubs(s.clubs);
 const minorIndex=year-s.setup.foundingYear-1,majorIndex=year-firstMajorYear(s);
 if(!Number.isSafeInteger(year)||minorIndex<0||preparation&&(s.setup.entry!=='afterMinors'||year!==s.setup.foundingYear+1)||!preparation&&majorIndex<0)throw new USRuleError('calendar');
 const groups=['A','B'].map(league=>s.clubs.filter(c=>c.league===league).map(c=>c.id));
 const majors=preparation?historicalUSSchedule(year).filter(g=>g.level==='MLB'):dateSchedule(majorSchedule(s.clubs,majorIndex),shifted(s.setup.calendars.MLB,year)).map(g=>({...g,level:'MLB' as const}));
 return [...majors,...MINOR_LEVELS.flatMap(level=>dateSchedule(minorSchedule(groups,level,minorIndex),shifted(s.setup.calendars[level],year)).map(g=>({...g,level})))];
}
function opening(s:SetupContext,year:number,p:USPersonnel,records:USProgressionRecords,organizations:Record<string,USOrganization>,preparation:boolean,twoWayQualified:string[]=[]){
 validatePersonnel(p);validateUSAnnualContractBook(records.annualBook);
 for(const club of s.clubs){
  const assigned=Object.values(organizations[club.id]??{}).flat(),owned=p.rights[club.id];
  if(owned?.length!==175||assigned.length!==175||new Set(assigned).size!==175||assigned.some(id=>!owned.includes(id)))throw new USRuleError('roster');
  for(const id of p.rights[club.id]!)if(!records.entries[id]||!p.contracts[id]?.salaries.some(row=>row.year===year))throw new USRuleError('contract');
 }
 const expansion=s.setup.expansion.map(c=>c.id),schedule=usExpansionOpeningSchedule(s,year,preparation);
 const first=schedule.map(g=>g.date).sort()[0]!;
 if(Object.values(p.rights).flat().some(id=>records.entries[id]!.firstSignedOn>first))throw new USRuleError('contract');
 return createUSSeason({seed:s.seed,year,clubs:s.clubs,players:p.players,reserve40:p.reserve40,organizations,twoWayQualified,firstSignedOn:Object.fromEntries(Object.entries(records.entries).map(([id,e])=>[id,e.firstSignedOn])),schedule,...(preparation?{majorParticipants:s.clubs.filter(c=>!expansion.includes(c.id)).map(c=>c.id),trainingReserve:expansion}:{})});
}

/** A new development pool contains only currently uncontracted fictional entrants.
 * Domestic eligibility is an undrafted pool, never an invented historical selection. */
function developmentSupply(s:ExpandedState,date:string){
 const signedYear=Number(date.slice(0,4)),openingYear=s.expansion.year;
 const rows:DevelopmentSigning[]=[],entries:Record<string,USFirstEntryRecord>={};
 const missing=s.clubs.reduce((n,c)=>n+175-s.personnel.rights[c.id]!.length,0);
 const catcherNeed=s.clubs.reduce((n,c)=>n+Math.min(175-s.personnel.rights[c.id]!.length,Math.max(0,12-s.personnel.rights[c.id]!.filter(id=>s.personnel.players[id]!.position==='C').length)),0);
 for(let batch=0;rows.length<missing*2||rows.filter(r=>!isPitcher(r.player)&&r.player.position==='C').length<catcherNeed*2;batch++){
  if(batch>=32)throw new USRuleError('roster');
  for(const source of developmentClass(`${s.seed}|us-expansion-r1`,signedYear,batch)){
   const id=`us-expansion:${s.setup.foundingYear}:${source.id}`,identity=createUSIdentity(s.seed,id);
   if(s.personnel.players[id]||entries[id])throw new USRuleError('roster');
   const {player,entry}=prepareUSFirstEntry(s.seed,{...source,id},identity,date,'recorded-action');entries[id]=entry;
   rows.push({player,identity,career:{signedAge:entry.signedAge,professionalSeasons:[],professionalExperienceSeasons:[],majorContractStartYears:[],service:[{year:signedYear,days:0,basis:'recorded'}],hasMajorExperience:false,continuousClubSince:signedYear},contract:{kind:'minor',signedYear,majorSalaryGuaranteed:false,signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false,salaries:[signedYear,openingYear].map(year=>({year,majorUSD:MAJOR_MINIMUM_USD_2026,minorWeeklyUSD:MINOR_WEEKLY_USD_2026.Rookie}))}});
  }
 }
 return {rows,entries};
}

/** Complete a saved seventy-pick draft at its explicit approved D18 date. Returns
 * the fully open next season; rejected dates or rosters never mutate the input. */
export function finishUSExpansionOrganizations(source:ExpandedState,completedOn:string):USRenewedOpening {
 const year=source.expansion.year,signedYear=source.setup.foundingYear;
 if(source.phase!=='expansion'||!source.records||source.records.expansionCompleted||source.year!==year||year!==signedYear+1||completedOn!==`${signedYear}-11-18`||!validISODate(completedOn)||source.expansion.draft.phase!=='complete'||source.expansion.draft.picks.length!==70)throw new USRuleError('draftState');
 validateClubs(source.clubs);validatePersonnel(source.personnel);validateUSAnnualContractBook(source.records.annualBook);
 if(source.expansion.draft.expansion.join('|')!==source.setup.expansion.map(c=>c.id).join('|')||new Set([...source.expansion.draft.existing,...source.expansion.draft.expansion]).size!==32||source.clubs.some(c=>!source.personnel.rights[c.id]||source.personnel.rights[c.id]!.length>175))throw new USRuleError('roster');
 const supply=developmentSupply(source,completedOn),done=finishExpansionRosters(source.expansion,source.personnel,supply.rows);
 const records:USProgressionRecords={...source.records,entries:{...source.records.entries},annualBook:structuredClone(source.records.annualBook),administration:{...source.records.administration,[signedYear]:{...source.records.administration[signedYear]}},entryPayBeforeRoster:{...source.records.entryPayBeforeRoster,[signedYear]:{...source.records.entryPayBeforeRoster[signedYear]}},fixedOpeningRosters:Object.fromEntries(source.clubs.map(c=>[c.id,[...done.organizations[c.id]!.MLB]]))};
 const additions:Record<string,string[]>={};
 for(const club of source.clubs){
  additions[club.id]=done.personnel.rights[club.id]!.filter(id=>!source.personnel.players[id]);
  const wanted=175-source.personnel.rights[club.id]!.length;
  if(additions[club.id]!.length!==wanted)throw new USRuleError('roster');
  for(const id of additions[club.id]!){
   const entry=supply.entries[id]!,player=done.personnel.players[id]!,contract=done.personnel.contracts[id]!,level=US_LEVELS.find(l=>done.organizations[club.id]![l].includes(id))!;
   const weekly=MINOR_WEEKLY_USD_2026[level==='MLB'?'AAA':level];
   contract.salaries=contract.salaries.map(row=>({...row,minorWeeklyUSD:weekly}));
   if(contract.previousTerms)contract.previousTerms=contract.previousTerms.map(c=>({...c,salaries:c.salaries.map(row=>({...row,minorWeeklyUSD:weekly}))}));
   const firstTerms=contract.previousTerms?.find(c=>c.kind==='minor'&&c.signedYear===signedYear)??contract;
   records.entryPayBeforeRoster[signedYear]![id]={contract:structuredClone(firstTerms),level:level==='MLB'?'AAA':level};
   records.entries[id]=entry;
   if(contract.kind==='minor')records.annualBook.minorTerms[id]=firstUSMinorTerm(player.birthday,completedOn);else delete records.annualBook.minorTerms[id];
   // D18 is a real signing, not a completed salary year. December settlement
   // supplies the observed compensation after the winter calendar is played.
   records.annualBook.compensation[id]=[];
   records.administration[signedYear]![id]={year:signedYear,majorAppearance:false,professionalActiveDays:0,professionalInjuredDays:0,minorActiveDays:0,minorInjuredDays:0,minorDevelopmentDays:0,restrictedForRefusalDays:0,entireSeasonMajorList:false,majorServiceDays:0,majorListDays:0,optionedDays:0,optionYearUsed:false,fullProfessionalSeason:false,minorContractSeason:false};
  }
 }
 if(Object.values(additions).flat().length!==source.clubs.reduce((n,c)=>n+175-source.personnel.rights[c.id]!.length,0))throw new USRuleError('roster');
 // Existing minor terms also stop when their UPC is selected for the new40.
 for(const id of Object.values(done.personnel.reserve40).flat())delete records.annualBook.minorTerms[id];
 records.expansionCompleted={version:1,completedOn,openingYear:year,firstMajorYear:firstMajorYear(source),session:structuredClone(source.expansion),additions};
 return {personnel:done.personnel,records,organizations:done.organizations};
}
export function completeUSExpansion(source:ExpandedState,completedOn:string):OpeningState {
 const year=source.expansion.year,done=finishUSExpansionOrganizations(source,completedOn),records=done.records;
 const preparation=source.setup.entry==='afterMinors',season=opening(source,year,done.personnel,records,done.organizations,preparation);
 const {expansion:_closed,...base}=source;
 return {...base,year,phase:preparation?'preparation':'regular',personnel:done.personnel,records,season:usSeasonData(season)} as OpeningState;
}

export interface USRenewedOpening {personnel:USPersonnel;records:USProgressionRecords;organizations:Record<string,USOrganization>}
/** After the preparation season, its explicit annual close/contract/transaction
 * workflow supplies a complete roster. This function does not waive, release,
 * negotiate or invent an annual signing date to make a shortage disappear. */
export function openUSFirstMajorSeason(source:Extract<USGameState,{phase:'preparation'}>,renewed:USRenewedOpening):Extract<USGameState,{phase:'regular'}> {
 const year=source.year+1;
 if(source.phase!=='preparation'||source.setup.entry!=='afterMinors'||year!==firstMajorYear(source)||!renewed.records.expansionCompleted||!renewed.records.annualBook.closedSeasons?.includes(source.year)||!renewed.records.annualBook.appliedYears.includes(year)||source.season.next!==source.season.schedule.length||!source.season.postseason?.champion||MINOR_LEVELS.some(level=>!source.season.minorPostseasons?.[level]?.champion))throw new USRuleError('calendar');
 const personnel=structuredClone(renewed.personnel),organizations=structuredClone(renewed.organizations),records={...renewed.records,fixedOpeningRosters:Object.fromEntries(source.clubs.map(c=>[c.id,[...organizations[c.id]!.MLB]]))};
 const season=opening(source,year,personnel,records,organizations,false,[...source.season.twoWayQualified]);
 return {...source,phase:'regular',year,personnel,records,season:usSeasonData(season)};
}
