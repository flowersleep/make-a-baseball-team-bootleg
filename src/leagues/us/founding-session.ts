import {createUSSeason} from './season';
import {historicalUSSchedule} from './historical-calendar';
import {usSeasonData,type USGameState,type USProgressionRecords} from './state';
import {USRuleError} from './types';
import {createUSLiveSeasonAdministration} from './live-season-administration';
import {prepareUSProspectSeason} from './prospect-career';
import {reconstructUSHistoricalLotteries} from './historical-lottery';
import {prepareUSFoundingRecruitment} from './founding-recruitment';
import {addCalendarDays} from './calendar';

/** The original starts its club in the founding year after generating prior history.
 * Keep that year's incumbent league: skipping directly to expansion would erase a year. */
export function openUSFoundingSeason(source:Extract<USGameState,{phase:'history'}>):Extract<USGameState,{phase:'foundingSeason'}>{
 if(source.history.stage!=='complete'||source.history.year!==source.setup.foundingYear)throw new USRuleError('calendar');
 const {history,...base}=structuredClone(source),personnel=history.personnel;
 for(const club of base.setup.expansion){personnel.rights[club.id]=[];personnel.reserve40[club.id]=[];}
 const records:USProgressionRecords={policyKey:history.policyKey,entries:history.entries,annualBook:history.annualBook,archives:history.archives,bootstrapProfessionalEstimates:history.bootstrapProfessionalEstimates,administration:history.administration,fixedOpeningRosters:history.fixedOpeningRosters,administrativeDecisions:history.administrativeDecisions,entryPayBeforeRoster:history.entryPayBeforeRoster,...(history.budget?{budget:history.budget}:{})};
 const season=createUSSeason({seed:base.seed,year:base.year,clubs:history.clubs,players:personnel.players,organizations:history.organizations,reserve40:personnel.reserve40,twoWayQualified:[],firstSignedOn:Object.fromEntries(Object.entries(history.entries).map(([id,e])=>[id,e.firstSignedOn])),schedule:historicalUSSchedule(base.year)});
 records.historicalLottery=reconstructUSHistoricalLotteries(base.seed,history.archives.map(a=>({year:a.year,scores:a.regular,qualifiers:Object.values(a.postseason.seeds).flat()})));
 if(history.prospects){records.prospects=history.prospects;season.prospectRanking=prepareUSProspectSeason({seed:base.seed,year:base.year,openingDate:season.registration.opening,personnel,entries:records.entries,administration:records.administration,book:records.prospects});}
 if(history.openingPayroll){season.liveAdministration=createUSLiveSeasonAdministration(base.year);season.liveAdministration.payroll=history.openingPayroll;season.liveAdministration.through=history.openingPayroll.through;}
 const state:Extract<USGameState,{phase:'foundingSeason'}>={...base,phase:'foundingSeason',personnel,records,season:usSeasonData(season)};
 // Older baseline fixtures without the approved budget book remain readable;
 // only current production history supplies authority to open live markets.
 if(records.budget){
  const through=season.liveAdministration?.through;if(!through)throw new USRuleError('calendar');
  prepareUSFoundingRecruitment(state,addCalendarDays(through,1));
 }
 return state;
}
