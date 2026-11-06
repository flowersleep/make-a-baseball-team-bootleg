/** Carry actual winter cash/payroll and completed rule decisions into the next
 * playing season. This bridge never auto-consents, fills vacancies or rerolls FA. */
import {usSeasonData,type USGameState} from './state';
import {usOpeningRostersReady,validateUSOpeningSession} from './opening-roster-session';
import {createUSSeason} from './season';
import {usExpansionOpeningSchedule} from './expansion-transition';
import {createUSLiveSeasonAdministration} from './live-season-administration';
import {prepareUSProspectSeason} from './prospect-career';
import {USRuleError} from './types';
import {requireUSOpeningAssignmentDate} from './opening-calendar';
import {usWinterNegotiationsCompleted} from './live-daily-market';
import {carryUSPlayingFreeAgency} from './in-season-market';
type Winter=Extract<USGameState,{phase:'offseason'}>;
export interface USCompletedWinter {
 completedYear:number;closedOn:string;
 session:Winter['offseason'];opening:NonNullable<NonNullable<Winter['winter']>['opening']>;
 events:NonNullable<Winter['winter']>['events'];
 dailyMarketAtOpening?:Winter['offseason'];
}
export function openUSLiveNextSeason(s:Winter):Extract<USGameState,{phase:'preparation'|'regular'}> {
 requireUSOpeningAssignmentDate(s);
 const w=s.winter,year=s.year+1;
 if(!w||w.opening?.stage!=='ready'||!usWinterNegotiationsCompleted(s)||!usOpeningRostersReady(s)||w.marketBlocks?.length||!s.records.budget?.actuals?.some(a=>a.year===s.year))throw new USRuleError('roster');
 validateUSOpeningSession(s);
 const preparation=s.setup.entry==='afterMinors'&&year===s.setup.foundingYear+1,expansion=s.setup.expansion.map(c=>c.id);
 const season=createUSSeason({seed:s.seed,year,clubs:s.clubs,players:s.personnel.players,reserve40:s.personnel.reserve40,organizations:w.organizations,twoWayQualified:s.closingSeason.twoWayQualified,firstSignedOn:Object.fromEntries(Object.entries(s.records.entries).map(([id,e])=>[id,e.firstSignedOn])),schedule:usExpansionOpeningSchedule(s,year,preparation),...(preparation?{majorParticipants:s.clubs.filter(c=>!expansion.includes(c.id)).map(c=>c.id),trainingReserve:expansion}:{})});
 if(s.date>season.schedule[0]!.date||Number(s.date.slice(0,4))!==year)throw new USRuleError('calendar');
 const administration=createUSLiveSeasonAdministration(year),payroll=w.payroll.ledgers[year];
 if(!payroll||payroll.through!==w.payroll.through)throw new USRuleError('calendar');
 administration.payroll=payroll;administration.through=payroll.through;season.liveAdministration=administration;season.rosterTransactions=w.transactions;
 if(s.records.prospects)season.prospectRanking=prepareUSProspectSeason({seed:s.seed,year,openingDate:season.registration.opening,personnel:s.personnel,entries:s.records.entries,administration:s.records.administration,book:s.records.prospects});
 const freeAgency=w.completedMarket?carryUSPlayingFreeAgency(s):undefined;
 const completed:USCompletedWinter={completedYear:s.year,closedOn:s.date,session:w.completedMarket?.session??s.offseason,opening:structuredClone(w.opening),events:structuredClone(w.events),...(freeAgency?{dailyMarketAtOpening:structuredClone(freeAgency.session)}:{})};
 // Rule5 selection archives its completed session on the December meeting
 // date. Opening carries that receipt instead of adding the same year twice.
 const rule5History=s.records.rule5History?.some(r=>r.year===w.rule5!.year)?s.records.rule5History:[...(s.records.rule5History??[]),w.rule5!];
 const records={...s.records,winterQO:[...(s.records.winterQO??[]),w.qo],rule5History,liveWinters:[...(s.records.liveWinters??[]),completed]};
 return {mode:s.mode,schema:s.schema,seed:s.seed,year,userClub:s.userClub,clubs:s.clubs,setup:s.setup,date:s.date,recruitment:s.recruitment,phase:preparation?'preparation':'regular',personnel:s.personnel,records,season:usSeasonData(season),...(freeAgency?{freeAgency}:{})};
}
