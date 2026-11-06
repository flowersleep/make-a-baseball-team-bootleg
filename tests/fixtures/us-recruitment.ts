/** Small transaction/UI fixture only; deliberately no played-game evidence. */
import {usSetupFixture} from './us-game';
import {US_LEVELS} from '../../src/leagues/us/player-supply';
import {defaultUSCalendar} from '../../src/leagues/us/calendar';
import {createUSFoundingTraining} from '../../src/leagues/us/founding-training';
import {createUSLiveSeasonAdministration} from '../../src/leagues/us/live-season-administration';
import {emptyUSAnnualContractBook} from '../../src/leagues/us/annual-contracts';
import {emptyUSCareerTransactions} from '../../src/leagues/us/career-transactions';
import {createUSCashLedger} from '../../src/leagues/us/cash-ledger';
import {buildUSAmateurDraftOrder} from '../../src/leagues/us/draft-order';
import {createUSRecruitmentYear} from '../../src/leagues/us/recruitment-factory';
import {registrationLedger} from '../../src/leagues/us/service-ledger';
import type {USPlayingState} from '../../src/leagues/us/state';
export function usRecruitmentFixture():USPlayingState {
 const b=usSetupFixture(),year=2026,ids=b.clubs.map(c=>c.id),setup={...b.setup,foundingYear:year,calendars:Object.fromEntries(US_LEVELS.map(l=>[l,defaultUSCalendar(year+1,l)])) as typeof b.setup.calendars};
 const history=b.clubs.map((c,i)=>({clubId:c.id,payee:false,cbtPayor:false,postseason:(i<18||i>=30?0:i<22?1:i<26?2:i<28?3:i===28?4:5) as 0|1|2|3|4|5,records:i>=30?[]:[{year:year-1,wins:40+i,losses:122-i}],lottery:{previousPayee:false,previousLottery:false,twoYearsAgoLottery:false},cbRound:null}));
 const order=buildUSAmateurDraftOrder({seed:b.seed,year,clubs:history,priorityClubs:['us:user','us:cpu'],unrankedSupplementalPlacement:'first',ppiClubs:[],qoAwards:[],qoSignings:[],cbtDropClubs:[],unsignedAwards:[],bonusPenaltyForfeitures:[],cbTrades:[],forfeitureAwards:[]});
 const y=createUSRecruitmentYear({seed:b.seed,order,internationalOpenedOn:'2026-01-15',activeFrom:Object.fromEntries(ids.map(c=>[c,'2026-01-15'])),pools:Object.fromEntries(ids.map(c=>[c,{initialUSD:6679200,acquiredUSD:0,tradedAwayUSD:0,chargedUSD:0}]))}).year;
 const administration=createUSLiveSeasonAdministration(year);administration.through='2026-01-14';administration.payroll.through=administration.through;
 return {...b,setup,phase:'foundingSeason',year,date:'2026-01-15',personnel:{players:{},identities:{},careers:{},contracts:{},rights:Object.fromEntries(ids.map(c=>[c,[]])),reserve40:Object.fromEntries(ids.map(c=>[c,[]]))},records:{policyKey:'synthetic-transaction-fixture',entries:{},annualBook:emptyUSAnnualContractBook(),archives:[],bootstrapProfessionalEstimates:{},administration:{},fixedOpeningRosters:{},administrativeDecisions:[],entryPayBeforeRoster:{},budget:{version:1,cash:createUSCashLedger(Object.fromEntries(ids.map(c=>[c,{date:'2026-01-15',usd:70000000,basis:'approvedInitialCapital',receiptId:'fixture:'+c}]))),ownership:emptyUSCareerTransactions(),forecasts:[],winters:[],carryover:{}}},season:{organizations:Object.fromEntries(ids.filter(c=>!['us:user','us:cpu'].includes(c)).map(c=>[c,Object.fromEntries(US_LEVELS.map(l=>[l,[]]))])) as never,schedule:[],next:0,scores:[],arms:{},rotation:{},lines:Object.fromEntries(US_LEVELS.map(l=>[l,{}])) as never,twoWayQualified:[],registration:registrationLedger('2026-03-26','2026-09-27'),firstSignedOn:{},liveAdministration:administration,foundingTraining:createUSFoundingTraining(setup)},recruitment:{version:1,years:{[year]:y}}};
}
