import {beforeAll,expect,it} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../src/leagues/us/identity';
import {emptyUSAnnualContractBook} from '../src/leagues/us/annual-contracts';
import {openUSFreeAgency,submitUSFAOffer,usFAOfferFits} from '../src/leagues/us/free-agency';
import {createUSQOSession,chooseUSQO,US_QO_AMOUNT_2026} from '../src/leagues/us/qualifying-offers';
import {advanceUSQOOffseasonMarket,answerUSMarketQualifyingOffers,usQOMarketReservations} from '../src/leagues/us/qo-market';
import type {USPersonnel,USDContract} from '../src/leagues/us/personnel';
import type {USOffseasonSession} from '../src/leagues/us/offseason-session';
import type {Player} from '../src/model/types';
import {advanceUSHistoricalWinterMarket,type USHistoricalWinterMarket} from '../src/leagues/us/historical-winter-market';
import {createUSWinterCalendar} from '../src/leagues/us/winter-calendar';
let raw:Player;beforeAll(()=>{raw=developmentClass('qo-market',2020,0)[0]!});
function fixture(weak=false){
 const personnel:USPersonnel={players:{},identities:{},careers:{},contracts:{},rights:{former:[],buyer:[]},reserve40:{former:[],buyer:[]}};
 for(const id of ['qo','other']){
  const p=structuredClone(raw);p.id=id;p.teamId=null;p.status='freeAgent';p.contract=null;p.birthday=weak?'1988-01-01':'1998-01-01';p.proSince=2020;p.scouting.current=weak?40:65;
  const identity=createUSIdentity('qo-market',id);applyUSIdentity(p,identity);personnel.players[id]=p;personnel.identities[id]=identity;personnel.careers[id]={signedAge:22,professionalSeasons:[],majorContractStartYears:[2020],service:Array.from({length:7},(_,n)=>({year:2020+n,days:172,basis:'recorded'})),hasMajorExperience:true,continuousClubSince:2020};
 }
 const book=emptyUSAnnualContractBook();
 let qo=createUSQOSession({seed:'qo-market',completedYear:2026,opens:'2026-10-29',offerDeadline:'2026-11-02',responseDeadline:'2026-11-18',nextDraftDate:'2027-07-11',players:[{player:personnel.players.qo!,clubId:'former',facts:{sixYearFreeAgent:true,priorOffer:'never',seasonOpening:'2026-03-26',seasonClosing:'2026-09-27',ownedFrom:'2020-07-15',ownershipThrough:'2026-10-28',receiptId:'generated-complete-ownership'}}]});
 qo=chooseUSQO(qo,'qo','offer','2026-11-02','user',{payrollLimitUSD:125000000,committedUSD:0,minimumRosterReservationUSD:0});
 const market=openUSFreeAgency(personnel,book,{seed:'qo-market',year:2027,userClubId:'buyer',openingDate:'2026-11-03',formerClubs:{qo:{clubId:'former',continuousClubSince:2020},other:{clubId:'former',continuousClubSince:2020}},freeAgentContractKinds:{qo:'major',other:'major'},budgets:{former:{payrollLimitUSD:125000000,cashUSD:70000000,committedPayroll:{}},buyer:{payrollLimitUSD:125000000,cashUSD:70000000,committedPayroll:{}}},compensation:{qo:{former:{status:'clear'},buyer:{status:'pending',reason:'QO-compensation-receipt'}},other:{former:{status:'clear'},buyer:{status:'clear'}}},qualifyingOfferReservations:usQOMarketReservations(qo)});
 for(const t of Object.values(market.talks))t.interest={};
 const session:USOffseasonSession={version:1,completedYear:2026,stage:'freeAgency',plans:[],decisions:{},formerClubs:{},pendingMinorFreeAgents:[],market};
 const old:USDContract={clubId:'former',kind:'major',signedYear:2026,majorSalaryGuaranteed:true,signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false,salaries:[{year:2026,majorUSD:780000,minorWeeklyUSD:0,minorAnnualUSD:127100}]};
 return {personnel,book,session,qo,releasedContracts:{qo:old},classifications:{former:{payee:true,cbtPayor:false},buyer:{payee:false,cbtPayor:false}}};
}
it('reserves a pending QO once and accounts for an alternative own-club offer without double spending',()=>{
 const x=fixture(),m=x.session.market!,offer={years:1,annualUSD:110000000,bonusUSD:0,noTrade:false};
 expect(usFAOfferFits(m,'other','former',offer)).toBe(false);expect(usFAOfferFits(m,'qo','former',offer)).toBe(true);
 expect(usFAOfferFits(m,'other','buyer',offer)).toBe(true);
});
it('commits accepted external contract, QO decline and both draft consequences in one resumable transaction',()=>{
 const x=fixture();x.session.market=submitUSFAOffer(x.session.market!,'qo','buyer',{years:4,annualUSD:40000000,bonusUSD:0,noTrade:false});
 const before=JSON.stringify(x),r=advanceUSQOOffseasonMarket(x),again=advanceUSQOOffseasonMarket(JSON.parse(before));expect(r).toEqual(again);
 expect(r.personnel.players.qo!.teamId).toBe('buyer');expect(r.qo.players.qo!.response).toMatchObject({kind:'decline',date:'2026-11-03',basis:'signedContract'});
 expect(r.qo.signings).toHaveLength(1);expect(r.qo.signings[0]!.compensation?.penalty.internationalUSD).toBe(500000);expect(r.session.market!.qualifyingOfferReservations).toEqual({});expect(JSON.stringify(x)).toBe(before);
});
it('reserves the last 40-man place until November18, then converts QO into an incumbent contract',()=>{
 const x=fixture(true);x.session.market!.round=6; // next market round November23, after Q-date
 for(let i=0;i<39;i++){
  const id=`owned${i}`;x.personnel.players[id]={...structuredClone(x.personnel.players.qo!),id,status:'active',teamId:'former'};x.personnel.identities[id]=createUSIdentity('qo-owned',id);x.personnel.careers[id]=structuredClone(x.personnel.careers.qo!);x.personnel.contracts[id]={...structuredClone(x.releasedContracts.qo),clubId:'former'};x.personnel.rights.former!.push(id);x.personnel.reserve40.former!.push(id);
 }
 const r=answerUSMarketQualifyingOffers({...x,date:'2026-11-18',receipts:[]});expect(r.qo.players.qo!.response?.kind).toBe('accept');expect(r.personnel.reserve40.former).toHaveLength(40);
 expect(r.personnel.contracts.qo!.salaries[0]!.majorUSD).toBe(US_QO_AMOUNT_2026);expect(r.session.market!.budgets.former!.committedPayroll['2027']).toBe(US_QO_AMOUNT_2026);
 expect(r.session.market!.talks.qo!.signed?.date).toBe('2026-11-18');expect(r.session.market!.qualifyingOfferReservations).toEqual({});expect(()=>answerUSMarketQualifyingOffers({...x,...r,date:'2026-11-18',releasedContracts:x.releasedContracts})).toThrow();
});
it('runs all 16 historical rounds across January with a separately persisted November18 boundary',()=>{
 const x=fixture(true);x.session.market!.cpuOnly=true;
 const calendar=createUSWinterCalendar(2026,{kind:'observed',worldSeriesEndedOn:'2026-10-28'});
 const run=(resume:boolean)=>{
  let state:USHistoricalWinterMarket={version:1,calendar,date:'2026-11-02',personnel:x.personnel,book:x.book,session:x.session,qo:x.qo,qoContracts:[],rosterDecisions:[],events:[]};
  const observed:string[]=[];
  while(state.session.stage==='freeAgency'){
   state=advanceUSHistoricalWinterMarket(state,{classifications:x.classifications,releasedContracts:x.releasedContracts,fixedOpeningRosters:{former:[],buyer:[]},observeBefore:date=>observed.push(date)});
   if(resume)state=JSON.parse(JSON.stringify(state));
  }return {state,observed};
 };
 const a=run(false);expect(run(true)).toEqual(a);expect(a.state.session.stage).toBe('complete');
 expect(a.state.events.filter(e=>e.kind==='marketRound').map(e=>e.date)).toEqual(calendar.roundDates);
 expect(a.state.events.filter(e=>e.kind==='reserveList')).toEqual([{date:'2026-11-18',kind:'reserveList'}]);
 expect(a.state.qoContracts).toHaveLength(1);expect(a.observed).toEqual([...a.observed].sort());expect(a.state.date).toBe('2027-01-26');
});
