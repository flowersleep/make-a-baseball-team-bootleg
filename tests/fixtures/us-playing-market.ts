/** Focused saved-market fixture. No synthetic game result is production proof. */
import {usArrivalFixture} from './us-arrival';
import {openUSFreeAgency} from '../../src/leagues/us/free-agency';
import {openUSMinorFreeAgency} from '../../src/leagues/us/minor-free-agency';
import {emptyUSAnnualContractBook} from '../../src/leagues/us/annual-contracts';
import {advanceUSOffseasonMarket,type USOffseasonSession} from '../../src/leagues/us/offseason-session';
import {continueUSOffseasonFreeAgency} from '../../src/leagues/us/continuing-free-agency';
import type {USPlayingFreeAgency} from '../../src/leagues/us/in-season-market';
import type {USPlayingState} from '../../src/leagues/us/state';
import {createUSLiveSeasonAdministration} from '../../src/leagues/us/live-season-administration';
export function usPlayingMarketFixture(){
 const {s,signing}=usArrivalFixture(),id=signing.id,book=emptyUSAnnualContractBook(),calendar=s.offseason.minorMarket!.calendars.club!['2027']!;
 const market=openUSFreeAgency(s.personnel,book,{seed:s.seed,year:2027,userClubId:'club',openingDate:'2026-11-06',formerClubs:{[id]:{clubId:'club',continuousClubSince:2026}},freeAgentContractKinds:{[id]:'major'},budgets:{club:{cashUSD:10_000_000,payrollLimitUSD:125_000_000,committedPayroll:{}}},compensation:{[id]:{club:{status:'clear'}}}});
 const minorMarket=openUSMinorFreeAgency(s.personnel,book,{seed:s.seed,year:2027,userClubId:'club',openingDate:'2026-11-06',formerClubs:{},freeAgentContractKinds:{},targetLevels:{},budgets:{club:{cashUSD:10_000_000,annualLimitUSD:15_000_000,committedPayroll:{}}},calendars:{club:{2027:calendar,2028:{...calendar,year:2028}}}});
 let session:USOffseasonSession={version:1,completedYear:2026,stage:'freeAgency',plans:[],decisions:{},formerClubs:{[id]:{clubId:'club',continuousClubSince:2026}},pendingMinorFreeAgents:[],market,minorMarket};
 for(let i=0;i<16;i++)session=advanceUSOffseasonMarket(s.personnel,book,session).session;
 session=continueUSOffseasonFreeAgency(s.personnel,session,'2027-02-02');session.market!.assignmentRequired=true;
 const f={version:1,policy:'FA-D',session,calendar:{completedYear:2026},qo:{},classifications:{club:{}},placements:{},marketBlocks:[],rosterJobs:{},marketEntries:[],events:[],arrivalSerial:0,arrivalHistory:[],assignmentReviews:{}} as unknown as USPlayingFreeAgency;
 const a=createUSLiveSeasonAdministration(2027);a.through='2027-04-30';a.payroll.through=a.through;
 const playing={...s,year:2027,phase:'regular',freeAgency:f,records:{...s.records,budget:{}},season:{...s.playing!.season,schedule:[],scores:[],next:0,liveAdministration:a}} as unknown as USPlayingState;
 delete playing.winter;return {s:playing,signing,f};
}
