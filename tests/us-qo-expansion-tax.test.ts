import {beforeAll,expect,it} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../src/leagues/us/identity';
import {createUSQOSession,chooseUSQO,answerUSQualifyingOffer,usQOCompensationClearance,US_QO_AMOUNT_2026} from '../src/leagues/us/qualifying-offers';
import {applyUSQOAcceptedContracts} from '../src/leagues/us/qo-contracts';
import {startExpansionSession,chooseExpansionOrder,nextExpansionClub,commitExpansionPick} from '../src/leagues/us/expansion-session';
import {protect} from '../src/leagues/us/expansion';
import {recordUSCareerOwnership,recordUSCareerQualifyingOffers,validateUSCareerTransactions,usQOFactsFromCareer,type USCareerTransactions} from '../src/leagues/us/career-transactions';
import {emptyUSAnnualContractBook,applyUSAnnualContractDecisions} from '../src/leagues/us/annual-contracts';
import {finalizeUSCareerYear} from '../src/leagues/us/annual-career';
import {registrationLedger,registerDay} from '../src/leagues/us/service-ledger';
import {beginUSOffseason,chooseUSOffseasonContract,openUSOffseasonMarket,submitUSOffseasonMajorOffer,advanceUSOffseasonMarket} from '../src/leagues/us/offseason-session';
import {validateUSDContract,type USDContract,type USPersonnel} from '../src/leagues/us/personnel';
import {createUSPayrollLedger,createUSPayrollClubCalendar,payrollAssignment,recordUSPayrollDay,recordUSPayrollPayment,settleUSPayroll} from '../src/leagues/us/payroll-ledger';
import {recordUSPayrollContractEvidence} from '../src/leagues/us/payroll-contract-evidence';
import {createT0MinorPayrollCalendar} from '../src/leagues/us/minor-payroll-calendar';
import {addCalendarDays} from '../src/leagues/us/calendar';
import {closingUSLiveCBT} from '../src/leagues/us/live-closing-tax';
import type {USGameState} from '../src/leagues/us/state';
import type {Player} from '../src/model/types';

type Winter=Extract<USGameState,{phase:'offseason'}>;
const existing=Array.from({length:30},(_,n)=>`club${n}`),all=[...existing,'new-a','new-b'];
let raw:Player;beforeAll(()=>{raw=developmentClass('qo-expansion',2020,0)[0]!});
function calendars(year:number){
 const dates=Object.fromEntries(['AAA','AA','High-A','A','Rookie'].map(level=>[level,{opening:`${year}-04-01`,lastGame:`${year}-09-20`}])) as Parameters<typeof createT0MinorPayrollCalendar>[2];
 const c=createUSPayrollClubCalendar(`${year}-03-26`,`${year}-09-27`,createT0MinorPayrollCalendar(year,`${year}-03-26`,dates));return Object.fromEntries(all.map(id=>[id,c]));
}
function fixture(released=false){
 const p={...structuredClone(raw),id:'qo',teamId:existing[0]!,status:'active' as const,contract:null,birthday:'1988-01-01',proSince:2020};p.scouting.current=40;
 const identity=createUSIdentity('qo-expansion',p.id);applyUSIdentity(p,identity);
 const old:USDContract={clubId:p.teamId,kind:'major',signedYear:2026,signedOn:'2026-01-01',signingBonusUSD:2000000,majorSalaryGuaranteed:true,noTrade:false,waivedExpansionProtection:false,salaries:[{year:2026,majorUSD:10000000,minorAnnualUSD:127100,minorWeeklyUSD:0}]};
 let personnel:USPersonnel={players:{qo:p},identities:{qo:identity},contracts:{qo:old},rights:Object.fromEntries(all.map(id=>[id,id===p.teamId?['qo']:[]])),reserve40:Object.fromEntries(all.map(id=>[id,id===p.teamId?['qo']:[]])),careers:{qo:{signedAge:22,professionalSeasons:[2020,2021,2022,2023,2024,2025,2026],professionalExperienceSeasons:[2020,2021,2022,2023,2024,2025,2026],majorContractStartYears:[2020,2026],service:Array.from({length:7},(_,i)=>({year:2020+i,days:172,basis:'recorded'})),hasMajorExperience:true,continuousClubSince:2020}}};
 let q=createUSQOSession({seed:'qo-expansion',completedYear:2026,opens:'2026-10-29',offerDeadline:'2026-11-02',responseDeadline:'2026-11-18',nextDraftDate:'2027-07-11',players:[{player:p,clubId:old.clubId,facts:{sixYearFreeAgent:true,priorOffer:'never',seasonOpening:'2026-03-26',seasonClosing:'2026-09-27',ownedFrom:'2020-07-15',ownershipThrough:'2026-11-02',receiptId:'observed-owner'}}]});
 q=chooseUSQO(q,p.id,'offer','2026-11-02','user',{payrollLimitUSD:125000000,committedUSD:0,minimumRosterReservationUSD:0});q=answerUSQualifyingOffer(q,p.id,'2026-11-18');expect(q.players.qo!.response?.kind).toBe('accept');
 let ownership:USCareerTransactions={version:1,players:{qo:{firstSignedOn:'2020-07-15',through:'2026-11-02',qualifyingOffers:[],events:[{id:'first',date:'2020-07-15',fromClub:null,toClub:old.clubId,kind:'firstContract',basis:'generated-contract-transaction'}]}}};
 ownership=recordUSCareerQualifyingOffers(ownership,q);
 if(released){personnel=structuredClone(personnel);personnel.players.qo!.status='freeAgent';personnel.players.qo!.teamId=null;delete personnel.contracts.qo;personnel.rights[old.clubId]=[];personnel.reserve40[old.clubId]=[];ownership=recordUSCareerOwnership(ownership,personnel,{},'2026-11-03');}
 const accepted=applyUSQOAcceptedContracts(personnel,q,[],{qo:old});personnel=accepted.personnel;ownership=recordUSCareerOwnership(ownership,personnel,{},'2026-11-18');
 let session=startExpansionSession('qo-expansion',2027,personnel,existing,['new-a','new-b']);session=chooseExpansionOrder(session,session.coinWinner,'first');
 // An explicit unprotected test player, not a change to CPU protection policy.
 for(const club of existing)session={...session,draft:protect(session.draft,session.candidates,club,[])};
 const recipient=nextExpansionClub(session)!,picked=commitExpansionPick(session,personnel,recipient,p.id);ownership=recordUSCareerOwnership(ownership,picked.personnel,{},'2026-11-18');
 const c=picked.personnel.contracts.qo!,ledger=createUSPayrollLedger(2026),cal=calendars(2026);
 for(let day=ledger.opening;day<=ledger.closing;day=addCalendarDays(day,1)){
  const current=day>='2026-11-18'?c:released&&day>='2026-11-03'?null:old;
  recordUSPayrollDay(ledger,day,current?.salaries.some(r=>r.year===2026)?{qo:payrollAssignment(current,2026,'2020-07-15','MLB','active')}:{});recordUSPayrollContractEvidence(ledger,day,day,current?{qo:current}:{});
 }
 recordUSPayrollPayment(ledger,{id:'expired-bonus',playerId:p.id,clubId:old.clubId,date:old.signedOn!,kind:'signingBonus',usd:old.signingBonusUSD});
 const receipt=settleUSPayroll(ledger,cal),observed={ledger,receipt,calendars:cal,releasedObligations:[]};
 const state={year:2026,clubs:all.map(id=>({id})),closingContracts:{qo:old},closingSeason:{registration:{opening:'2026-03-26',closing:'2026-09-27'}},records:{archives:[],budget:{ownership,forecasts:[],actuals:[]},completedSeasons:[{year:2026,payrollReceipt:receipt,financialPayroll:{ledger,calendars:cal,releasedObligations:[]}}]}} as unknown as Winter;
 return {old,accepted,picked,recipient,ownership,observed,state};
}
it('uses the actual QO-then-expansion snapshot on the same day and excludes the expired UPC compensation',()=>{
 for(const released of [false,true]){
  const f=fixture(released),before=JSON.stringify(f),snapshot=f.ownership.players.qo!.events.at(-1)!,r=closingUSLiveCBT(f.state,f.observed),a=r[f.old.clubId]!.assignmentReconciliations![0]!;
  expect(snapshot.assignedContract).toEqual(f.picked.personnel.contracts.qo);expect(snapshot.date).toBe(f.accepted.receipts[0]!.date);expect(snapshot.assignedContract!.acceptedQualifyingOffer!.receiptId).toBe(f.accepted.receipts[0]!.id);
  expect(a.compensation.heldFrom).toBe('2026-11-18');expect(a.compensation.totalUSD).toBe(0);expect(a.compensation.years[0]!.paymentReceiptIds).toEqual([]);expect(a.reconciliation.kind).toBe('none');
  expect(r[f.old.clubId]!.salaryValueUSD).toBe(12000000);expect(r[f.recipient]!.salaryValueUSD).toBe(0);expect(a.assigneeValue!.valuation!.salaryByYear).toEqual({2027:US_QO_AMOUNT_2026});expect(f.observed.receipt.players.qo!.totalUSD).toBe(12000000);
  expect(JSON.stringify(f)).toBe(before);const restored=JSON.parse(before);expect(closingUSLiveCBT(restored.state,restored.observed)).toEqual(r);
 }
});
it('retains the QO origin and receiving AAV after next-year JSON load without importing old bonus or salary',()=>{
 const f=fixture(true),first=closingUSLiveCBT(f.state,f.observed),state=JSON.parse(JSON.stringify(f.state)) as Winter,c=structuredClone(f.picked.personnel.contracts.qo!),ledger=createUSPayrollLedger(2027),cal=calendars(2027);
 for(let day=ledger.opening;day<=ledger.closing;day=addCalendarDays(day,1)){recordUSPayrollDay(ledger,day,{qo:payrollAssignment(c,2027,'2020-07-15','MLB','active')});recordUSPayrollContractEvidence(ledger,day,day,{qo:c});}
 const receipt=settleUSPayroll(ledger,cal);state.year=2027;state.closingContracts={qo:c};state.closingSeason.registration={...state.closingSeason.registration,opening:'2027-03-26',closing:'2027-09-27'};
 state.records.budget!.actuals!.push({year:2026,cbt:JSON.parse(JSON.stringify(first))} as NonNullable<NonNullable<Winter['records']['budget']>['actuals']>[number]);state.records.completedSeasons!.push({year:2027,payrollReceipt:receipt,financialPayroll:{ledger,calendars:cal,releasedObligations:[]}} as unknown as NonNullable<Winter['records']['completedSeasons']>[number]);
 const before=JSON.stringify(state),next=closingUSLiveCBT(state,{ledger,receipt,calendars:cal,releasedObligations:[]});expect(next[f.old.clubId]!.salaryValueUSD).toBe(0);expect(next[f.old.clubId]!.adjustmentsUSD).toBe(0);expect(next[f.recipient]!.salaryValueUSD).toBe(US_QO_AMOUNT_2026);expect(JSON.stringify(state)).toBe(before);
});
it('does not backfill legacy same-day evidence and rejects changed ownership, QO identity, date or expired terms',()=>{
 for(const change of [
  (f:ReturnType<typeof fixture>)=>{delete f.state.records.budget!.ownership.players.qo!.events.at(-1)!.assignedContract;},
  (f:ReturnType<typeof fixture>)=>{delete f.state.records.budget!.ownership.players.qo!.events.at(-1)!.assignedContract!.acceptedQualifyingOffer;},
  (f:ReturnType<typeof fixture>)=>{f.state.records.budget!.ownership.players.qo!.events.at(-1)!.assignedContract!.acceptedQualifyingOffer!.playerId='someone-else';},
  (f:ReturnType<typeof fixture>)=>{f.state.records.budget!.ownership.players.qo!.events.at(-1)!.assignedContract!.clubId='club1';},
  (f:ReturnType<typeof fixture>)=>{f.state.records.budget!.ownership.players.qo!.events.at(-1)!.assignedContract!.previousTerms![0]!.salaries[0]!.year=2027;},
 ]){const f=fixture(true);change(f);const before=JSON.stringify(f);expect(()=>closingUSLiveCBT(f.state,f.observed)).toThrow();expect(JSON.stringify(f)).toBe(before);}
 const f=fixture();for(const change of [(c:USDContract)=>{c.acceptedQualifyingOffer!.date='2026-11-19';},(c:USDContract)=>{c.acceptedQualifyingOffer!.annualUSD++;}]){const c=structuredClone(f.picked.personnel.contracts.qo!);change(c);expect(()=>validateUSDContract(c)).toThrow();}
 const saved=JSON.parse(JSON.stringify(f.ownership));expect(()=>validateUSCareerTransactions(saved)).not.toThrow();f.picked.personnel.contracts.qo!.salaries[0]!.majorUSD++;expect(saved).toEqual(f.ownership);
});
it('finishes the accepted QO year, retains prior-offer ineligibility and signs an independent next-season FA contract',()=>{
 const f=fixture(true),before=JSON.stringify(f),kept=applyUSAnnualContractDecisions(f.picked.personnel,emptyUSAnnualContractBook(),2026,[{id:'qo',action:'keep'}]);
 expect(kept.personnel.contracts.qo).toEqual(f.picked.personnel.contracts.qo);
 // This is an administrative lifecycle fixture, not a simulated championship:
 // dated active registrations earn service; no appearances or game results are invented.
 const registration=registrationLedger('2027-03-26','2027-09-27');let activeDays=0;
 for(let day=registration.opening;day<=registration.closing;day=addCalendarDays(day,1)){registerDay(registration,day,{qo:'active'});activeDays++;}
 const closed=finalizeUSCareerYear(kept.personnel,registration,{qo:{majorAppearance:false,professionalActiveDays:activeDays,professionalInjuredDays:0,minorActiveDays:0,minorInjuredDays:0,minorDevelopmentDays:0,restrictedForRefusalDays:0,entireSeasonMajorList:true}});
 expect(closed.records.qo).toMatchObject({majorServiceDays:172,majorActiveDays:activeDays,optionYearUsed:false});
 let ownership=recordUSCareerOwnership(f.ownership,closed.personnel,{},'2027-11-02');
 const facts=usQOFactsFromCareer(JSON.parse(JSON.stringify(ownership)),'qo',{clubId:f.recipient,sixYearFreeAgent:true,seasonOpening:registration.opening,seasonClosing:registration.closing,through:'2027-11-02'});
 expect(facts).toMatchObject({priorOffer:'received',ownedFrom:'2026-11-18',ownershipThrough:'2027-11-02'});
 const qo=createUSQOSession({seed:'qo-lifecycle',completedYear:2027,opens:'2027-10-29',offerDeadline:'2027-11-02',responseDeadline:'2027-11-18',nextDraftDate:'2028-07-11',players:[{player:closed.personnel.players.qo!,clubId:f.recipient,facts}]});
 expect(qo.players.qo!.eligibility).toBe('previousOffer');expect(()=>chooseUSQO(qo,'qo','offer','2027-11-02','user',{payrollLimitUSD:125000000,committedUSD:0,minimumRosterReservationUSD:0})).toThrow();
 let session=beginUSOffseason(closed.personnel,kept.book,2027);expect(session.plans[0]!.status).toBe('majorFreeAgent');session=chooseUSOffseasonContract(session,{id:'qo',action:'freeAgency'});
 const budgets=Object.fromEntries(all.map(id=>[id,{payrollLimitUSD:125000000,cashUSD:70000000,committedPayroll:{}}])),compensation={qo:Object.fromEntries(all.map(id=>[id,usQOCompensationClearance(qo,'qo',id,'2027-11-03')]))};
 expect(Object.values(compensation.qo).every(c=>c.status==='clear')).toBe(true);
 let market=openUSOffseasonMarket(closed.personnel,kept.book,session,{seed:'qo-lifecycle',userClubId:f.old.clubId,openingDate:'2027-11-03',budgets,compensation});
 ownership=recordUSCareerOwnership(ownership,market.personnel,{},'2027-11-03');expect(market.personnel.contracts.qo).toBeUndefined();
 // Isolate the user's actual offer from unrelated synthetic empty-club CPU bids.
 market.session.market!.talks.qo!.interest={};market.session=submitUSOffseasonMajorOffer(market.session,'qo',{years:1,annualUSD:2000000,bonusUSD:0,noTrade:false});
 const saved=JSON.stringify(market),run=(m:typeof market)=>{for(let round=0;round<16&&!m.session.market!.talks.qo!.signed;round++)m=advanceUSOffseasonMarket(m.personnel,m.book,m.session);return m;};
 const signed=run(market),restored=run(JSON.parse(saved));expect(restored).toEqual(signed);
 const acceptance=signed.session.market!.talks.qo!.signed!,contract=signed.personnel.contracts.qo!;expect(acceptance).toBeDefined();
 expect(contract).toMatchObject({clubId:f.old.clubId,signedYear:2028,signedOn:acceptance.date,majorSalaryGuaranteed:true,salaries:[{year:2028,majorUSD:2000000}]});expect(contract.acceptedQualifyingOffer).toBeUndefined();expect(contract.previousTerms).toBeUndefined();
 ownership=recordUSCareerOwnership(ownership,signed.personnel,{},acceptance.date);expect(ownership.players.qo!.qualifyingOffers).toHaveLength(1);expect(ownership.players.qo!.events.at(-1)).toMatchObject({fromClub:null,toClub:f.old.clubId,date:acceptance.date});
 expect(ownership.players.qo!.events.find(e=>e.assignedContract)?.assignedContract).toEqual(f.picked.personnel.contracts.qo);
 expect(signed.book.appliedYears).toEqual([2027,2028]);expect(JSON.stringify(f)).toBe(before);expect(JSON.stringify(market)).toBe(saved);
});
