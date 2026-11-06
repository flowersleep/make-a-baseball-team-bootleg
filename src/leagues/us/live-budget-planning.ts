/** Live M-budget forecasts use owned contracts and explicit placements. There
 * are no H1 invented replacements, fictional salaries or automatic signings. */
import type {USGameState,USPlayingState} from './state';
import type {USPersonnel} from './personnel';
import {usExpansionOpeningSchedule} from './expansion-transition';
import {createUSPayrollClubCalendars} from './payroll-calendars';
import {salaryT0MinorPlayer,type T0MinorPayrollCalendar} from './minor-payroll-calendar';
import {chooseUSRecruitmentPlacement} from './recruitment-transactions';
import {usWinterRecruitmentView} from './winter-recruitment';
import {MINOR_LEVELS,USRuleError,type MinorLevel} from './types';
export function projectUSLiveMinorBudget(s:Extract<USGameState,{phase:'offseason'}>,personnel:USPersonnel,minorIds:readonly string[]){
 if(!s.winter)throw new USRuleError('calendar');
 const calendars:Record<string,Record<string,T0MinorPayrollCalendar>>={},committedPayroll:Record<string,Record<string,number>>={},targetLevels:Record<string,Record<string,MinorLevel>>={};
 const view={...usWinterRecruitmentView(s),personnel} as USPlayingState;
 // Annual departures must not remain in the forecast's organization lists.
 view.season={...view.season,organizations:Object.fromEntries(s.clubs.map(c=>[c.id,Object.fromEntries(Object.entries(s.winter!.organizations[c.id]!).map(([l,ids])=>[l,ids.filter(id=>personnel.rights[c.id]!.includes(id))]))])) as typeof view.season.organizations};
 for(const year of [s.year+1,s.year+2]){
  const prep=s.setup.entry==='afterMinors'&&year===s.setup.foundingYear+1,schedule=usExpansionOpeningSchedule(s,year,prep),major=schedule.filter(g=>g.level==='MLB').map(g=>g.date).sort();
  const template=createUSPayrollClubCalendars({year,clubs:s.clubs,schedule,registration:{opening:major[0]!,closing:major.at(-1)!,through:null,players:{}}});
  for(const club of s.clubs){
   const calendar=template[club.id]!.minor;(calendars[club.id]??={})[year]=calendar;let total=0;
   for(const id of personnel.rights[club.id]!){
    const c=personnel.contracts[id]!,row=c.salaries.find(r=>r.year===year);if(!row)continue;
    const planned=s.placements[id];if(!planned)throw new USRuleError('roster');
    const level=planned==='MLB'||planned==='Reserve'?'AAA':planned;
    if(c.kind==='minor')total+=salaryT0MinorPlayer(calendar,`${year}-01-01`,level,'minor',row.minorWeeklyUSD).usd;
    else if(!c.majorSalaryGuaranteed&&planned!=='MLB'){
     const dates=calendar.levels[level],days=Math.round((Date.parse(dates.paidSeasonClosing)-Date.parse(dates.paidSeasonOpening))/86400000)+1;
     total+=Math.max(row.minorAnnualUSD??0,row.minorWeeklyUSD*days/7);
    }
   }
   (committedPayroll[club.id]??={})[year]=Math.round(total*100)/100;
  }
 }
 for(const id of minorIds){const p=personnel.players[id];if(!p||p.status!=='freeAgent')throw new USRuleError('contract');targetLevels[id]={};
  for(const c of s.clubs){const placement=chooseUSRecruitmentPlacement(view,c.id,p),previous=s.placements[id];
   // An unavailable proposal still needs a salary quote. Keep its documented
   // former minor level; the actual175-place gate forbids a phantom signing.
   const level=placement?.level??previous;if(!MINOR_LEVELS.includes(level as MinorLevel))throw new USRuleError('roster');targetLevels[id]![c.id]=level as MinorLevel;
  }
 }
 return {basis:'owned-contract-placement-projection' as const,calendars,committedPayroll,targetLevels};
}
