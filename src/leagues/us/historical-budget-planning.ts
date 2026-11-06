/** Historical market forecasts are separate from contracts, payroll and actual roster
 * records. H1 source-generated candidates fill only projection vacancies; no candidate
 * is signed or given professional activity by this module. */
import type {Player} from '../../model/types';
import {currentValue,isPitcher} from '../../league/players';
import {historicalDevelopmentPool,selectHistoricalDevelopmentAdditions,assignHistoricalOrganization} from './historical-supply';
import {historicalUSSchedule} from './historical-calendar';
import {createUSPayrollClubCalendars} from './payroll-calendars';
import {salaryT0MinorPlayer,type T0MinorPayrollCalendar} from './minor-payroll-calendar';
import {MINOR_WEEKLY_USD_2026} from './minor-contracts';
import type {USPersonnel} from './personnel';
import {US_LEVELS,type USLevel,type USOrganization} from './player-supply';
import {USRuleError,type USClub,type MinorLevel} from './types';

export interface USHistoricalBudgetProjection {
 basis:'H1-source-roster-projection';year:number;
 /** These entries are prospective only. They must never be merged into personnel. */
 provisionalEntrants:Record<string,string[]>;
 placements:Record<string,USLevel>;
 organizations:Record<string,USOrganization>;
 targetLevels:Record<string,Record<string,MinorLevel>>;
 calendars:Record<string,Record<string,T0MinorPayrollCalendar>>;
 /** Signed existing payroll only. Future H1 candidates are reported separately. */
 minorCommittedPayroll:Record<string,Record<string,number>>;
 minorVacancyReservations:Record<string,Record<string,{id:string;level:MinorLevel;usd:number}[]>>;
}
const roundCent=(n:number)=>Math.round(n*100)/100;
const days=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)+1;
/** Reuse the accepted actual league membership and original fixture dates, without
 * inventing future postseason qualification or counting the forecast as games played. */
export function historicalUSPayrollTemplates(clubs:USClub[],year:number) {
 const schedule=historicalUSSchedule(year),major=schedule.filter(g=>g.level==='MLB');
 return createUSPayrollClubCalendars({year,clubs,schedule,registration:{opening:major[0]!.date,closing:major.at(-1)!.date,through:null,players:{}}});
}
function levelOf(org:USOrganization,id:string):USLevel {
 const level=US_LEVELS.find(l=>org[l].includes(id));if(!level)throw new USRuleError('roster');return level;
}
/** Explicit current ownership and already-approved annual decisions must be supplied.
 * Missing future contract rows are not replaced with imaginary renewals. */
export function projectUSHistoricalBudget(input:{seed:string;year:number;clubs:USClub[];personnel:USPersonnel;minorFreeAgentIds:readonly string[]}):USHistoricalBudgetProjection {
 const {seed,year,clubs,personnel}=input;
 if(!seed||!Number.isSafeInteger(year)||clubs.length!==30||new Set(input.minorFreeAgentIds).size!==input.minorFreeAgentIds.length)throw new USRuleError('clubs');
 const result:USHistoricalBudgetProjection={basis:'H1-source-roster-projection',year,provisionalEntrants:{},placements:{},organizations:{},targetLevels:{},calendars:{},minorCommittedPayroll:{},minorVacancyReservations:{}};
 const templates=[historicalUSPayrollTemplates(clubs,year),historicalUSPayrollTemplates(clubs,year+1)];
 for(const club of clubs){
  const ids=personnel.rights[club.id];if(!ids||ids.length>175)throw new USRuleError('roster');
  const owned=ids.map(id=>{const p=personnel.players[id];if(!p||p.teamId!==club.id||p.status!=='active'||!personnel.contracts[id])throw new USRuleError('contract');return p;});
  const supply=owned.length<175?historicalDevelopmentPool(seed,year,club.id):[];
  const entrants=selectHistoricalDevelopmentAdditions(owned,supply).map(r=>r.player),pool=[...owned,...entrants],org=assignHistoricalOrganization(pool);
  result.organizations[club.id]=org;result.provisionalEntrants[club.id]=entrants.map(p=>p.id);
  for(const id of ids)result.placements[id]=levelOf(org,id);
  result.calendars[club.id]={};result.minorCommittedPayroll[club.id]={};result.minorVacancyReservations[club.id]={};
  for(const [offset,template] of templates.entries()){
   const future=year+offset,calendar=template[club.id]!.minor;result.calendars[club.id]![future]=calendar;
   let committed=0;
   for(const id of ids){
    const contract=personnel.contracts[id]!,row=contract.salaries.find(r=>r.year===future);if(!row)continue;
    const planned=levelOf(org,id),level=planned==='MLB'?'AAA':planned;
    if(contract.kind==='minor')committed+=salaryT0MinorPlayer(calendar,`${future}-01-01`,level,'minor',row.minorWeeklyUSD).usd;
    else if(!contract.majorSalaryGuaranteed&&planned!=='MLB'){
     const dates=calendar.levels[level],paidDays=days(dates.paidSeasonOpening,dates.paidSeasonClosing);
     committed+=Math.max(row.minorAnnualUSD??0,row.minorWeeklyUSD*paidDays/7);
    }
   }
   result.minorCommittedPayroll[club.id]![future]=roundCent(committed);
   result.minorVacancyReservations[club.id]![future]=entrants.map(p=>{
    const planned=levelOf(org,p.id),level=planned==='MLB'?'AAA':planned;
    return {id:p.id,level,usd:salaryT0MinorPlayer(calendar,`${future}-01-01`,level,'minor',MINOR_WEEKLY_USD_2026[level]).usd};
   });
  }
  // A proposed minor FA takes one prospective place in this planning view. When an
  // organization is already full, the market separately forbids an actual signing;
  // a same-role replacement here only supplies its mandatory comparison price.
  for(const id of input.minorFreeAgentIds){
   const candidate=personnel.players[id];if(!candidate||candidate.status!=='freeAgent'||candidate.teamId!==null)throw new USRuleError('contract');
   let candidatePool:Player[];
   if(owned.length<175){const hypothetical=[...owned,candidate];candidatePool=[...hypothetical,...selectHistoricalDevelopmentAdditions(hypothetical,supply).map(r=>r.player)];}
   else{
    const same=(p:Player)=>isPitcher(p)===isPitcher(candidate)&&(isPitcher(candidate)||candidate.position==='C'||p.position!=='C');
    const replacement=[...pool].filter(same).sort((a,b)=>currentValue(a)-currentValue(b)||a.id.localeCompare(b.id,'en'))[0];
    if(!replacement)throw new USRuleError('roster');candidatePool=[...pool.filter(p=>p!==replacement),candidate];
   }
   const candidateOrg=assignHistoricalOrganization(candidatePool);
   const level=levelOf(candidateOrg,id);(result.targetLevels[id]??={})[club.id]=level==='MLB'?'AAA':level;
  }
 }
 return result;
}
