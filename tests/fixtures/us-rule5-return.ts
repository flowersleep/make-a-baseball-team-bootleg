/** Evidence-bearing synthetic workflow fixture, never a production save. */
import {usSeptemberFixture} from './us-september';
import {US_LEVELS} from '../../src/leagues/us/player-supply';
import {usPlayingMarketView} from '../../src/leagues/us/in-season-market';
import {createUSPayrollLedger,createUSPayrollClubCalendar,settleUSPayroll} from '../../src/leagues/us/payroll-ledger';
import {createT0MinorPayrollCalendar} from '../../src/leagues/us/minor-payroll-calendar';
import {recordUSPlayerOwnershipInPlace,emptyUSCareerTransactions} from '../../src/leagues/us/career-transactions';
import {requestUSRosterWaivers,recordUSWaiverResponse,resolveUSRosterWaivers} from '../../src/leagues/us/roster-transactions';
import {addCalendarDays} from '../../src/leagues/us/calendar';
import type {USRule5Pick,USRule5Session} from '../../src/leagues/us/rule5-session';
export function usRule5ReturnFixture(){
 const {s,candidates}=usSeptemberFixture(),id=candidates[0]!,original=s.userClub,selector='selector',p=s.personnel,prior=structuredClone(p.contracts[id]!);
 prior.signedYear=2026;prior.signedOn='2026-01-15';p.contracts[id]={...prior,kind:'major',clubId:selector,salaries:[{year:2027,majorUSD:780000,minorAnnualUSD:127100,minorWeeklyUSD:1000}]};
 p.players[id]!.teamId=selector;p.rights[original]=p.rights[original]!.filter(pid=>pid!==id);p.rights[selector]=[id];p.reserve40[selector]=[id];
 for(const l of US_LEVELS)s.season.organizations[original]![l]=s.season.organizations[original]![l].filter(pid=>pid!==id);
 s.season.organizations[selector]={MLB:[id],AAA:[],AA:[],'High-A':[],A:[],Rookie:[]};s.clubs.push({...s.clubs[0]!,id:selector});
 s.setup.calendars={MLB:{opening:'2027-03-26',closing:'2027-09-27'}} as typeof s.setup.calendars;
 const b=s.records!.budget!;b.cash.opening[selector]={date:'2027-01-01',usd:70000000,receiptId:'fixture',basis:'approvedInitialCapital'};b.ownership=emptyUSCareerTransactions();
 for(const pid of Object.keys(p.contracts))recordUSPlayerOwnershipInPlace(b.ownership,p,s.records!.entries,pid,'2027-08-31',true);
 const pick:USRule5Pick={id,fromClub:original,toClub:selector,phase:'major',round:1,feeUSD:100000,date:'2026-12-09',contractAtSelection:prior};
 s.records!.rule5History=[{year:2026,picks:[pick]} as USRule5Session];
 const cal=createT0MinorPayrollCalendar(2026,'2026-03-26',{AAA:{opening:'2026-04-01',lastGame:'2026-09-20'},AA:{opening:'2026-04-01',lastGame:'2026-09-20'},'High-A':{opening:'2026-04-01',lastGame:'2026-09-20'},A:{opening:'2026-04-01',lastGame:'2026-09-20'},Rookie:{opening:'2026-06-01',lastGame:'2026-08-31'}}),calendar=createUSPayrollClubCalendar('2026-03-26','2026-09-27',cal),ledger=createUSPayrollLedger(2026);
 ledger.through='2026-12-31';ledger.players[id]=[{clubId:original,level:'AAA',firstSignedOn:'2020-07-15',contractKind:'minor',majorUSD:780000,minorAnnualUSD:0,minorWeeklyUSD:1000,majorSalaryGuaranteed:false,employment:'development',from:'2026-01-01',through:'2026-12-31'}];
 s.records!.archives=[{year:2026,payroll:ledger,payrollReceipt:settleUSPayroll(ledger,{[original]:calendar}),regular:[{level:'MLB',date:'2026-03-26'},{level:'MLB',date:'2026-09-27'}]}] as NonNullable<typeof s.records>['archives'];
 const f=s.freeAgency!;f.session.market!.budgets[selector]=structuredClone(f.session.market!.budgets[original]!);f.session.minorMarket!.budgets[selector]=structuredClone(f.session.minorMarket!.budgets[original]!);f.session.minorMarket!.calendars[selector]=structuredClone(f.session.minorMarket!.calendars[original]!);
 const v=usPlayingMarketView(s),w=v.winter!,key=`${pick.date}:${id}`;
 w.transactions.rule5Trials={[key]:{version:1,policy:'T-camp',playerId:id,selectedOn:pick.date,majorOpening:'2027-03-26',observedFrom:'2027-05-01',days:Array.from({length:15},(_,i)=>({date:addCalendarDays('2027-05-01',i),clubId:selector,kind:'regular'}))}};
 w.transactions=requestUSRosterWaivers(p,w.transactions,{id:'return-waiver',playerId:id,clubId:selector,kind:'outright',requestedAt:'2027-08-30T17:00:00Z',claimsCloseAt:'2027-09-01T17:00:00Z',validThrough:'2027-09-08',noticeReceiptId:'notice',priority:[original],priorityReceiptId:'priority'});
 w.transactions=recordUSWaiverResponse(w.transactions,'return-waiver',original,{decision:'pass',at:'2027-09-01T17:00:00Z',receiptId:'pass'});w.transactions=resolveUSRosterWaivers(w.transactions,'return-waiver','2027-09-01','cleared');
 const job={id:'return-job',incomingId:id,outgoingId:id,clubId:selector,level:'AAA' as const,waiverId:'return-waiver',stage:'waivers' as const,acceptedOn:'2027-08-30',origin:'rule5Return' as const};w.rosterJobs={[job.id]:job};
 return {s:v,id,pick,job,original,selector,calendar};
}
