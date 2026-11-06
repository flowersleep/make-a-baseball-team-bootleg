/** Payroll calendars from real fixture evidence. League opening/closing includes a club's
 * off days; playoff participants extend only through their own last actual postseason game. */
import {historicalAffiliates} from './historical-affiliates';
import {createT0MinorPayrollCalendar,type T0MinorSeasonDates} from './minor-payroll-calendar';
import {createUSPayrollClubCalendar,type USPayrollClubCalendar} from './payroll-ledger';
import type {USSeason,USScore} from './season';
import {MINOR_LEVELS,USRuleError,type MinorLevel} from './types';

type PayrollSeason=Pick<USSeason,'year'|'clubs'|'minorPostseasons'>&{
 schedule:readonly Pick<USScore,'home'|'away'|'date'|'level'>[];
 registration:Pick<USSeason['registration'],'opening'|'closing'>&Partial<Omit<USSeason['registration'],'opening'|'closing'>>;
};
export function createUSPayrollClubCalendars(season:PayrollSeason,historicalMinorPostseason?:{scores:USScore[]}):Record<string,USPayrollClubCalendar> {
  const historical=season.clubs.length===30,affiliates=historical?historicalAffiliates():[];
  const grouping=(club:string,level:MinorLevel):string=>{
    if(!historical)return level;
    const affiliate=affiliates.find(a=>a.club===club&&a.level===level);if(!affiliate)throw new USRuleError('clubs');return level+':'+affiliate.league;
  };
  const bounds:Record<string,T0MinorSeasonDates>={};
  for(const g of season.schedule){
    if(g.level==='MLB')continue;
    // The accepted 2026 AAA schedule includes interleague opponents; both memberships count.
    for(const key of new Set([grouping(g.home,g.level),grouping(g.away,g.level)])){
      const b=bounds[key];if(!b)bounds[key]={opening:g.date,lastGame:g.date};else{if(g.date<b.opening)b.opening=g.date;if(g.date>b.lastGame)b.lastGame=g.date;}
    }
  }
  const postseasonScores=[...(historicalMinorPostseason?.scores??[]),...Object.values(season.minorPostseasons??{}).flatMap(p=>p?.scores??[])];
  return Object.fromEntries(season.clubs.map(club=>{
    const dates={} as Record<MinorLevel,T0MinorSeasonDates>;
    for(const level of MINOR_LEVELS){
      const regular=bounds[grouping(club.id,level)];if(!regular)throw new USRuleError('calendar');
      const last=postseasonScores.filter(g=>g.level===level&&(g.home===club.id||g.away===club.id)).reduce((end,g)=>g.date>end?g.date:end,regular.lastGame);
      dates[level]={opening:regular.opening,lastGame:last};
    }
    const minor=createT0MinorPayrollCalendar(season.year,season.registration.opening,dates);
    return [club.id,createUSPayrollClubCalendar(season.registration.opening,season.registration.closing,minor)];
  }));
}
