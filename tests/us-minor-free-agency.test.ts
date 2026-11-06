import {beforeAll,expect,it} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../src/leagues/us/identity';
import {emptyUSAnnualContractBook,validateUSAnnualContractBook} from '../src/leagues/us/annual-contracts';
import {createT0MinorPayrollCalendar,salaryT0MinorPlayer} from '../src/leagues/us/minor-payroll-calendar';
import {advanceUSMinorFARound,openUSMinorFreeAgency,submitUSMinorFAOffer,validateUSMinorFAOffer,usMinorFAAnnualCosts,type OpenUSMinorFreeAgencyInput} from '../src/leagues/us/minor-free-agency';
import {openUSFreeAgency} from '../src/leagues/us/free-agency';
import {openUSOffseasonMinorMarket,advanceUSOffseasonMarket,submitUSOffseasonMajorOffer,submitUSOffseasonMinorOffer,usOffseasonMarketDate,type USOffseasonSession} from '../src/leagues/us/offseason-session';
import type {USPersonnel} from '../src/leagues/us/personnel';
import type {Player} from '../src/model/types';
import {continueUSMinorFreeAgency} from '../src/leagues/us/continuing-free-agency';
import {usMinorFADate,validateUSMinorFAMarket} from '../src/leagues/us/minor-free-agency';
let source:Player;
beforeAll(()=>{source=developmentClass('minor-fa-test',2020,0)[0]!;});
function state():USPersonnel {
 const s:USPersonnel={players:{},identities:{},careers:{},contracts:{},rights:{user:[],cpu:[],former:[]},reserve40:{user:[],cpu:[],former:[]}};
 for(const id of ['minor','major']){const p=structuredClone(source);p.id=id;p.status='freeAgent';p.teamId=null;p.contract=null;p.scouting.current=60;p.birthday='1998-01-01';p.proSince=2020;
  const identity=createUSIdentity('minor-fa-test',id);applyUSIdentity(p,identity);s.players[id]=p;s.identities[id]=identity;s.careers[id]={signedAge:22,professionalSeasons:[],majorContractStartYears:id==='major'?[2020]:[],service:Array.from({length:7},(_,i)=>({year:2020+i,days:id==='major'?172:0,basis:'recorded'})),hasMajorExperience:id==='major',continuousClubSince:2020};}
 return s;
}
function calendar(year:number){return createT0MinorPayrollCalendar(year,`${year}-03-26`,{AAA:{opening:`${year}-04-01`,lastGame:`${year}-09-20`},AA:{opening:`${year}-04-01`,lastGame:`${year}-09-20`},'High-A':{opening:`${year}-04-01`,lastGame:`${year}-09-20`},A:{opening:`${year}-04-01`,lastGame:`${year}-09-20`},Rookie:{opening:`${year}-06-01`,lastGame:`${year}-08-31`}});}
function input():OpenUSMinorFreeAgencyInput {return {seed:'minor-fa-test',year:2027,userClubId:'user',openingDate:'2026-11-10',formerClubs:{minor:{clubId:'former',continuousClubSince:2020}},freeAgentContractKinds:{minor:'minor'},targetLevels:{minor:{user:'AAA',cpu:'AA',former:'AA'}},budgets:Object.fromEntries(['user','cpu','former'].map(c=>[c,{annualLimitUSD:15000000,cashUSD:1000000,committedPayroll:{}}])),calendars:Object.fromEntries(['user','cpu','former'].map(c=>[c,{'2027':calendar(2027),'2028':calendar(2028)}]))};}
const offer={level:'AAA' as const,weeklyUSD:8400,seasons:2 as const,bonusUSD:10000,terminationGuaranteeUSD:10000};
it('continues Minor negotiations daily and dates the new UPC on its actual acceptance day',()=>{
 let p=state(),b=emptyUSAnnualContractBook(),m=openUSMinorFreeAgency(p,b,input());m.talks.minor!.interest={};
 for(let n=0;n<16;n++){const out=advanceUSMinorFARound(p,b,m);p=out.personnel;b=out.book;m=out.market;}
 m=continueUSMinorFreeAgency(p,m,'2027-02-02');expect(usMinorFADate(m)).toBe('2027-02-03');
 const day=advanceUSMinorFARound(p,b,m);expect(day.market.closed).toBe(false);expect(day.market.talks.minor!.unsigned).toBeUndefined();expect(usMinorFADate(day.market)).toBe('2027-02-04');
 m=submitUSMinorFAOffer(day.market,'minor','user',offer);const a=advanceUSMinorFARound(day.personnel,day.book,m),c=advanceUSMinorFARound(day.personnel,day.book,JSON.parse(JSON.stringify(m)));
 expect(c).toEqual(a);expect(a.market.talks.minor!.signed).toMatchObject({date:'2027-02-04',round:17});expect(a.book.minorTerms.minor!.signedOn).toBe('2027-02-04');validateUSMinorFAMarket(a.market);
});
it('retains a late released minor as unsigned when the final pending acceptance is resolved',()=>{
 const s=state(),b=emptyUSAnnualContractBook(),i=input();
 s.players.late={...structuredClone(s.players.minor!),id:'late'};s.identities.late=structuredClone(s.identities.minor!);s.careers.late=structuredClone(s.careers.minor!);
 i.formerClubs.late={clubId:'former',continuousClubSince:2020};i.freeAgentContractKinds.late='minor';i.targetLevels.late={...i.targetLevels.minor!};
 const m=openUSMinorFreeAgency(s,b,i);m.round=15;m.organizationLimit=175;m.deferRosterTransactions=true;m.pendingRoster=['minor'];
 for(const t of Object.values(m.talks)){t.interest={};t.offers={};}
 const out=advanceUSMinorFARound(s,b,JSON.parse(JSON.stringify(m)));
 expect(out.market.closed).toBe(true);expect(out.market.order.every(id=>out.market.talks[id]!.unsigned)).toBe(true);
 expect(out.market.decisions.filter(d=>d.kind==='unsigned').map(d=>d.id)).toEqual(['minor','late']);expect(out.personnel.rights.user).toEqual([]);
});
it('uses published weekly pay plus real T0 dates and scopes CBA caps to returning minor contracts',()=>{
 const s=state(),i=input(),m=openUSMinorFreeAgency(s,emptyUSAnnualContractBook(),i);
 expect(m.talks.minor!.price).toMatchObject({level:'AA',weeklyUSD:1040,seasons:2});
 expect(usMinorFAAnnualCosts(m,'user',offer)['2027']).toBe(salaryT0MinorPlayer(calendar(2027),'2027-01-01','AAA','minor',8400).usd);
 expect(()=>validateUSMinorFAOffer({...offer,weeklyUSD:8401})).toThrow();expect(()=>validateUSMinorFAOffer({...offer,bonusUSD:90001})).toThrow();expect(()=>validateUSMinorFAOffer({...offer,seasons:3 as 2})).toThrow();
 expect(()=>openUSMinorFreeAgency(s,emptyUSAnnualContractBook(),{...i,freeAgentContractKinds:{minor:'major'}})).toThrow();
 expect(()=>openUSFreeAgency(s,emptyUSAnnualContractBook(),{seed:i.seed,year:i.year,openingDate:i.openingDate,userClubId:'user',formerClubs:i.formerClubs,freeAgentContractKinds:i.freeAgentContractKinds,budgets:{user:{payrollLimitUSD:100000000,cashUSD:1000000,committedPayroll:{}}},compensation:{minor:{user:{status:'clear'}}}})).toThrow();
});
it('signs a two-year minor UPC without a 40-man promotion and keeps cash distinct from contingent guarantees',()=>{
 const s=state(),book=emptyUSAnnualContractBook();let m=openUSMinorFreeAgency(s,book,input());m.talks.minor!.interest={};m=submitUSMinorFAOffer(m,'minor','user',offer);
 const before=JSON.stringify([s,book,m]),out=advanceUSMinorFARound(s,book,m);
 expect(out.personnel.contracts.minor).toMatchObject({kind:'minor',majorSalaryGuaranteed:false,signingBonusUSD:10000,minorTerminationGuaranteeUSD:10000,signedYear:2027});expect(out.personnel.reserve40.user).toEqual([]);expect(out.personnel.rights.user).toEqual(['minor']);
 expect(out.book.minorTerms.minor).toMatchObject({startYear:2027,signedOn:'2026-11-10',first:false,seasons:2});validateUSAnnualContractBook(out.book);
 expect(out.market.budgets.user).toMatchObject({cashUSD:990000,reservedTerminationUSD:10000});expect(out.personnel.contracts.minor!.salaries.map(r=>r.year)).toEqual([2027,2028]);expect(JSON.stringify([s,book,m])).toBe(before);
});
it('survives the original sixteen rounds across JSON save/load with real future-year appropriations',()=>{
 const run=(resume:boolean)=>{let s=state(),b=emptyUSAnnualContractBook(),m=openUSMinorFreeAgency(s,b,input());for(let n=0;n<16;n++){const out=advanceUSMinorFARound(s,b,m);s=out.personnel;b=out.book;m=out.market;if(resume&&n===7)[s,b,m]=JSON.parse(JSON.stringify([s,b,m]));}return {s,b,m};};
 expect(run(true)).toEqual(run(false));expect(run(false).m.closed).toBe(true);
 const m=openUSMinorFreeAgency(state(),emptyUSAnnualContractBook(),input());m.budgets.user!.committedPayroll['2028']=14999999;expect(()=>submitUSMinorFAOffer(m,'minor','user',offer)).toThrow();
});
it('runs both markets on one clock and reserves their combined pending bonuses without double spending',()=>{
 const s=state(),b=emptyUSAnnualContractBook(),i=input();
 const major=openUSFreeAgency(s,b,{seed:i.seed,year:i.year,openingDate:i.openingDate,userClubId:'user',formerClubs:{major:{clubId:'former',continuousClubSince:2020}},freeAgentContractKinds:{major:'major'},budgets:Object.fromEntries(['user','cpu','former'].map(c=>[c,{payrollLimitUSD:100000000,cashUSD:1000,committedPayroll:{}}])),compensation:{major:{user:{status:'clear'},cpu:{status:'clear'},former:{status:'clear'}}}});major.talks.major!.interest={};
 let session:USOffseasonSession={version:1,completedYear:2026,stage:'freeAgency',plans:[],decisions:{},formerClubs:{major:{clubId:'former',continuousClubSince:2020},minor:{clubId:'former',continuousClubSince:2020}},pendingMinorFreeAgents:['minor'],market:major};
 session=openUSOffseasonMinorMarket(s,b,session,i);session.minorMarket!.talks.minor!.interest={};
 session=submitUSOffseasonMajorOffer(session,'major',{years:4,annualUSD:30000000,bonusUSD:400,noTrade:false});
 expect(()=>submitUSOffseasonMinorOffer(session,'minor',{...offer,bonusUSD:601,terminationGuaranteeUSD:0})).toThrow();
 session=submitUSOffseasonMinorOffer(session,'minor',{...offer,bonusUSD:600,terminationGuaranteeUSD:0});
 let result=advanceUSOffseasonMarket(s,b,session);expect(result.personnel.contracts.major!.kind).toBe('major');expect(result.personnel.contracts.minor!.kind).toBe('minor');expect(result.session.market!.budgets.user!.cashUSD).toBe(0);expect(result.session.minorMarket!.budgets.user!.cashUSD).toBe(0);
 expect(result.session.market!.round).toBe(1);expect(result.session.minorMarket!.round).toBe(1);
 for(let n=1;n<16;n++)result=advanceUSOffseasonMarket(result.personnel,result.book,JSON.parse(JSON.stringify(result.session)));
 expect(result.session.stage).toBe('complete');expect(result.session.pendingMinorFreeAgents).toEqual([]);expect(result.session.market!.round).toBe(result.session.minorMarket!.round);
});
it.each([0,15])('resumes a full-organization Minor acceptance without repeating Major round %s',round=>{
 const s=state(),b=emptyUSAnnualContractBook(),i=input();
 for(let n=0;n<174;n++){
  const id=`owned-${n}`,p=structuredClone(s.players.minor!);p.id=id;p.teamId='user';p.status='active';s.players[id]=p;s.identities[id]=structuredClone(s.identities.minor!);s.careers[id]=structuredClone(s.careers.minor!);s.rights.user!.push(id);
  s.contracts[id]={clubId:'user',kind:'minor',signedYear:2026,signedOn:'2026-01-15',salaries:[{year:2026,majorUSD:780000,minorWeeklyUSD:1040}],signingBonusUSD:0,majorSalaryGuaranteed:false,noTrade:false,waivedExpansionProtection:false};
 }
 const major=openUSFreeAgency(s,b,{seed:i.seed,year:i.year,openingDate:i.openingDate,userClubId:'user',organizationLimit:175,deferRosterTransactions:true,formerClubs:{major:{clubId:'former',continuousClubSince:2020}},freeAgentContractKinds:{major:'major'},budgets:Object.fromEntries(['user','cpu','former'].map(c=>[c,{payrollLimitUSD:100000000,cashUSD:1000000,committedPayroll:{}}])),compensation:{major:{user:{status:'clear'},cpu:{status:'clear'},former:{status:'clear'}}}});major.talks.major!.interest={};
 let session:USOffseasonSession={version:1,completedYear:2026,stage:'freeAgency',plans:[],decisions:{},formerClubs:{major:{clubId:'former',continuousClubSince:2020},minor:{clubId:'former',continuousClubSince:2020}},pendingMinorFreeAgents:['minor'],market:major};
 session=openUSOffseasonMinorMarket(s,b,session,i);session.minorMarket!.talks.minor!.interest={};session.market!.round=round;session.minorMarket!.round=round;
 session=submitUSOffseasonMajorOffer(session,'major',{years:4,annualUSD:30000000,bonusUSD:400,noTrade:false});session=submitUSOffseasonMinorOffer(session,'minor',{...offer,bonusUSD:600,terminationGuaranteeUSD:0});
 const date=usOffseasonMarketDate(session),first=advanceUSOffseasonMarket(s,b,session);
 expect(first.blocked).toEqual([{id:'minor',clubId:'user',reason:'organization175'}]);expect(first.personnel.rights.user).toHaveLength(175);expect(first.personnel.contracts.minor).toBeUndefined();expect(first.session.market!.round).toBe(round+1);expect(first.session.minorMarket!.round).toBe(round);expect(usOffseasonMarketDate(first.session)).toBe(date);
 const priorDecisions=structuredClone(first.session.market!.decisions),priorCommitments=structuredClone(first.session.market!.budgets.user!.committedPayroll);
 // The separate roster transaction has freed one place before this retry.
 const id='owned-0';first.personnel.rights.user=first.personnel.rights.user!.filter(p=>p!==id);delete first.personnel.contracts[id];first.personnel.players[id]!.teamId=null;first.personnel.players[id]!.status='freeAgent';
 const resumed=advanceUSOffseasonMarket(first.personnel,first.book,JSON.parse(JSON.stringify(first.session)));
 expect(resumed.blocked).toEqual([]);expect(resumed.personnel.rights.user).toHaveLength(175);expect(resumed.personnel.contracts.minor?.signedOn).toBe(date);expect(resumed.session.market!.decisions).toEqual(priorDecisions);expect(resumed.session.market!.budgets.user!.committedPayroll).toEqual(priorCommitments);expect(resumed.session.market!.budgets.user!.cashUSD).toBe(999000);expect(resumed.session.minorMarket!.round).toBe(round+1);expect(resumed.session.stage).toBe(round===15?'complete':'freeAgency');
});
