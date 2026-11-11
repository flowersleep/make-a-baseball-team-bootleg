import {cityById} from '../club/cities';
import {scenarioClubName} from '../content/scenarios/catalog';
import {MLB_FOUNDING_BUDGETS} from '../rules/profiles/mlb-founding';
import {mlbCareerAlignment} from '../rules/profiles/mlb-career-alignment';
import {openProfileCashAccount,profileNativeToCashCents} from './profile-cash-book';
import {profileCalendarDate} from './profile-calendar';
import {fillProfileHistoryVacancies,prepareProfileHistoryRosters} from './profile-major-history';
import {emptyRoster,type ExpansionSettings,type LeagueState} from './state';
import {recordOwnerFundedEntry} from './profile-entry-funding';

export const is34Career=(id:string|undefined)=>id==='mlbExpansion'||id==='mlbMontreal';

/** Only this optional scenario creates the two extra AI organizations. No cloned players,
 * backdated contracts, rewritten 30-club history or new financial assumptions. */
export function prepareCareerExpansion(s:LeagueState,settings:ExpansionSettings):void {
  if(!is34Career(settings.leagueScenario))return;
  if(s.league!=='mlb'||s.user||s.teams.length!==30)throw Error('34-club scenario requires a new 30-club history');
  const first=s.year+(settings.promotion==='immediate'?1:2);
  const alignment=mlbCareerAlignment({cityId:settings.cityId,seed:s.seed,firstTeamYear:first,userId:'new',companionId:'rival'});
  const sites=alignment.expansion!.established!,date=profileCalendarDate(s),added=[];
  if(!s.profileCash)throw Error('Scenario expansion requires the existing cash calendar');
  for(const [i,site] of sites.entries()){
    const city=cityById(site.cityId)!;
    const clubKey=site.cityId==='salt-lake-city'?'saltLake':site.cityId;
    const team={id:site.teamId,name:scenarioClubName(clubKey),short:scenarioClubName(clubKey,'short'),color:i===0?'#1b7f5a':'#6b3fa0',
      region:city.name,kind:'existing' as const,founded:s.year,firstTeamFrom:s.year+1,parent:{type:'midsize' as const,name:city.name},
      stadium:{name:city.stadium.name,size:'large' as const,capacity:city.stadium.seats,ownership:'municipalLease' as const}};
    s.teams.push(team);added.push(team);s.rosters[team.id]=emptyRoster();
    openProfileCashAccount(s.profileCash.cash,{id:`actual-opening:${team.id}`,clubId:team.id,openedOn:date,amountCents:profileNativeToCashCents(MLB_FOUNDING_BUDGETS.standard.fund),source:{kind:'owner-operating-capital',plan:'standard',evidenceRef:`career-expansion:${date}:${team.id}`}});
    recordOwnerFundedEntry(s,team.id,date);
  }
  const view={...s,teams:added};
  fillProfileHistoryVacancies(view,s.year,date,'expansion');
  prepareProfileHistoryRosters(view,s.year,date,true);
  s.majorRoster=view.majorRoster;
  // No major games until next season. Do not award major service for an unscheduled club.
  for(const team of added){const roster=s.rosters[team.id]!;roster.third.push(...roster.active);roster.active=[];}
  s.profileAssignments=alignment;
}

export function finishCareerFounding(s:LeagueState):void {
  const u=s.user;if(!u||!is34Career(u.settings.leagueScenario))return;
  u.leagueScenario={id:u.settings.leagueScenario!,since:s.year,seasons:[],initialPayroll:u.payrollBudget,events:['establishedAI:2','expansion:34']};
  u.scenario={status:'active'};
}
