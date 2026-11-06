import {beforeAll,expect,it} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../src/leagues/us/identity';
import {emptyUSAnnualContractBook} from '../src/leagues/us/annual-contracts';
import {advanceUSFARound,openUSFreeAgency,submitUSFAOffer,withdrawUSFAOffer,usFAResponse,resolveUSFACompensation,validateUSFAMarket,type USFAMarket} from '../src/leagues/us/free-agency';
import type {USPersonnel} from '../src/leagues/us/personnel';
import type {Player} from '../src/model/types';
import {applyUSRosterTransaction,emptyUSRosterTransactionBook} from '../src/leagues/us/roster-transactions';
import {continueUSMajorFreeAgency} from '../src/leagues/us/continuing-free-agency';
import {usFADate,usFAOfferValue} from '../src/leagues/us/free-agency';
let source:Player;
it('holds an accepted live offer before ownership, cash or salary changes and resumes after assignment review',()=>{
 const p=state(),book=emptyUSAnnualContractBook();let m=market(p);m.assignmentRequired=true;m.talks.p0!.interest={};
 m=submitUSFAOffer(m,'p0','user',{years:4,annualUSD:30000000,bonusUSD:1000,noTrade:false});
 const before=JSON.stringify({p,book,m}),held=advanceUSFARound(p,book,m);
 expect(held.blocked).toEqual([{id:'p0',clubId:'user',reason:'assignment'}]);expect(held.market.pendingRoster).toEqual(['p0']);
 expect(held.personnel).toBe(p);expect(held.book).toBe(book);expect(held.market.budgets).toEqual(m.budgets);expect(held.market.round).toBe(m.round);
 expect(held.market.decisions.some(d=>d.kind==='signed')).toBe(false);expect(JSON.stringify({p,book,m})).toBe(before);
 const restored=JSON.parse(JSON.stringify(held.market)) as USFAMarket;
 expect(advanceUSFARound(p,book,restored).blocked).toEqual(held.blocked);
 const out=advanceUSFARound(p,book,restored,signing=>signing.id==='p0'&&signing.contract.clubId==='user');
 expect(out.blocked).toEqual([]);expect(out.personnel.contracts.p0!.signedOn).toBe(usFADate(m));expect(out.market.budgets.user!.cashUSD).toBe(m.budgets.user!.cashUSD-1000);
 expect(out.market.decisions.filter(d=>d.kind==='signed')).toHaveLength(1);
});
it('continues unsigned winter talks daily with explicit new user offers and saved actual dates',()=>{
 let p=state(),b=emptyUSAnnualContractBook(),m=market(p);m.talks.p0!.interest={};
 for(let n=0;n<16;n++){const out=advanceUSFARound(p,b,m);p=out.personnel;b=out.book;m=out.market;}
 const old=JSON.stringify(m),closed=m;
 m=continueUSMajorFreeAgency(p,m,'2027-02-02');
 expect(m.continuation?.reopened).toEqual(['p0']);expect(m.talks.p0!.offers).toEqual({});expect(usFADate(m)).toBe('2027-02-03');expect(JSON.stringify(closed)).toBe(old);
 expect(()=>continueUSMajorFreeAgency(p,m,'2027-02-02')).toThrow();
 const day=advanceUSFARound(p,b,m);expect(day.market.closed).toBe(false);expect(day.market.round).toBe(17);expect(day.market.talks.p0!.unsigned).toBeUndefined();expect(usFADate(day.market)).toBe('2027-02-04');
 m=submitUSFAOffer(day.market,'p0','user',{years:4,annualUSD:30000000,bonusUSD:1000,noTrade:false});
 const a=advanceUSFARound(day.personnel,day.book,m),c=advanceUSFARound(day.personnel,day.book,JSON.parse(JSON.stringify(m)));
 expect(c).toEqual(a);expect(a.market.talks.p0!.signed).toMatchObject({date:'2027-02-04',round:17,clubId:'user'});expect(a.personnel.contracts.p0!.signedOn).toBe('2027-02-04');validateUSFAMarket(a.market);
});
it('keeps the source waiting days without turning every daily pass into a forced final-day signature',()=>{
 let p=state(),b=emptyUSAnnualContractBook(),m=market(p);m.talks.p0!.interest={};
 for(let n=0;n<16;n++){const out=advanceUSFARound(p,b,m);p=out.personnel;b=out.book;m=out.market;}
 m=continueUSMajorFreeAgency(p,m,'2027-02-02');const t=m.talks.p0!;t.floor=usFAOfferValue(t.price);t.patience=3;t.loyalty=0;
 m=submitUSFAOffer(m,'p0','user',t.price);
 for(let n=0;n<3;n++){const out=advanceUSFARound(p,b,m);p=out.personnel;b=out.book;m=out.market;expect(m.talks.p0!.signed).toBeUndefined();}
 const out=advanceUSFARound(p,b,JSON.parse(JSON.stringify(m)));expect(out.market.talks.p0!.signed?.date).toBe('2027-02-06');
 const tampered=structuredClone(out.market);tampered.continuation!.lastRoundOn='2027-02-03';expect(()=>validateUSFAMarket(tampered)).toThrow();
});
beforeAll(()=>{source=developmentClass('fa-annual-test',2020,0)[0]!;});
function state(count=1):USPersonnel {
 const s:USPersonnel={players:{},identities:{},careers:{},contracts:{},rights:{user:[],cpu:[],former:[]},reserve40:{user:[],cpu:[],former:[]}};
 for(let i=0;i<count;i++){
  const p=structuredClone(source),id='p'+i;p.id=id;p.teamId=null;p.status='freeAgent';p.contract=null;p.birthday='1998-01-01';p.proSince=2020;p.scouting.current=60;
  const identity=createUSIdentity('fa-test',id);applyUSIdentity(p,identity);s.players[id]=p;s.identities[id]=identity;s.careers[id]={signedAge:22,professionalSeasons:[],majorContractStartYears:[2020],service:Array.from({length:6},(_,n)=>({year:2020+n,days:172,basis:'recorded'})),hasMajorExperience:true,continuousClubSince:2020};
 }
 return s;
}
function market(s:USPersonnel,pending=false):USFAMarket {
 return openUSFreeAgency(s,emptyUSAnnualContractBook(),{seed:'fa-test',year:2027,userClubId:'user',openingDate:'2026-11-10',formerClubs:Object.fromEntries(Object.keys(s.players).map(id=>[id,{clubId:'former',continuousClubSince:2020}])),freeAgentContractKinds:Object.fromEntries(Object.keys(s.players).map(id=>[id,'major' as const])),budgets:Object.fromEntries(['user','cpu','former'].map(id=>[id,{payrollLimitUSD:100_000_000,cashUSD:50_000_000,committedPayroll:{}}])),compensation:Object.fromEntries(Object.keys(s.players).map(id=>[id,{user:pending?{status:'pending',reason:'qualifying-offer-draft-receipt'}:{status:'clear'},cpu:{status:'clear'},former:{status:'clear'}}]))});
}
it('closes a late released entrant when the final roster continuation has no bidding pass left',()=>{
 const s=state(2),b=emptyUSAnnualContractBook(),m=market(s);m.round=15;m.organizationLimit=175;m.deferRosterTransactions=true;m.pendingRoster=['p0'];
 for(const t of Object.values(m.talks)){t.interest={};t.offers={};}
 const out=advanceUSFARound(s,b,JSON.parse(JSON.stringify(m)));
 expect(out.market.closed).toBe(true);expect(out.market.order.every(id=>out.market.talks[id]!.unsigned)).toBe(true);
 expect(out.market.decisions.filter(d=>d.kind==='unsigned').map(d=>d.id)).toEqual(['p0','p1']);
 expect(out.personnel.rights.user).toEqual([]);
});
it('creates persisted C1/T1 asks and original source loyalty/bidding ratios deterministically',()=>{
 const s=state(3),a=market(s),b=market(JSON.parse(JSON.stringify(s)));expect(a).toEqual(b);expect(a.talks.p0!.price).toEqual({annualUSD:15_000_000,years:4,bonusUSD:0,noTrade:false});expect(a.talks.p0!.loyalty).toBeGreaterThanOrEqual(0.02);expect(a.talks.p0!.loyalty).toBeLessThanOrEqual(0.12);validateUSFAMarket(JSON.parse(JSON.stringify(a)));
});
it('reserves outstanding offers and every future contract year against explicit budgets',()=>{
 const s=state(2);let m=market(s);
 m=submitUSFAOffer(m,'p0','user',{years:4,annualUSD:60_000_000,bonusUSD:1_000_000,noTrade:false});
 expect(()=>submitUSFAOffer(m,'p1','user',{years:4,annualUSD:60_000_000,bonusUSD:0,noTrade:false})).toThrow();
 m=withdrawUSFAOffer(m,'p0','user');m.budgets.user!.committedPayroll['2029']=90_000_000;
 expect(()=>submitUSFAOffer(m,'p1','user',{years:4,annualUSD:15_000_000,bonusUSD:0,noTrade:false})).toThrow();
 expect(()=>submitUSFAOffer(m,'p1','user',{years:1,annualUSD:15_000_000,bonusUSD:50_000_001,noTrade:false})).toThrow();
 expect(()=>submitUSFAOffer(m,'p1','cpu',{years:1,annualUSD:15_000_000,bonusUSD:0,noTrade:false})).toThrow();
});
it('transacts a sufficiently valuable accepted offer with ownership, 40-man, cash and out-year commitments together',()=>{
 const s=state(),book=emptyUSAnnualContractBook();let m=market(s);m.talks.p0!.interest={};
 m=submitUSFAOffer(m,'p0','user',{years:4,annualUSD:30_000_000,bonusUSD:2_000_000,noTrade:true});expect(usFAResponse(m,'p0').state).toBe('great');
 const before=JSON.stringify([s,book,m]),out=advanceUSFARound(s,book,m);
 expect(out.personnel.players.p0).toMatchObject({status:'active',teamId:'user'});expect(out.personnel.reserve40.user).toEqual(['p0']);expect(out.personnel.rights.user).toEqual(['p0']);expect(out.personnel.contracts.p0).toMatchObject({signingBonusUSD:2_000_000,noTrade:true});
 expect(out.market.budgets.user!.cashUSD).toBe(48_000_000);expect(out.market.budgets.user!.committedPayroll['2030']).toBe(30_000_000);expect(out.market.talks.p0!.signed).toMatchObject({clubId:'user',date:'2026-11-10',round:0});expect(JSON.stringify([s,book,m])).toBe(before);
});
it('holds unknown qualifying-offer compensation and resumes without replaying CPU bids or changing ownership',()=>{
 const s=state(),book=emptyUSAnnualContractBook();let m=market(s,true);m.talks.p0!.interest={};m=submitUSFAOffer(m,'p0','user',{years:4,annualUSD:30_000_000,bonusUSD:0,noTrade:false});
 const first=advanceUSFARound(s,book,m);expect(first.blocked).toEqual([{id:'p0',clubId:'user',reason:'qualifying-offer-draft-receipt'}]);expect(first.personnel).toEqual(s);expect(first.market.round).toBe(0);
 expect(advanceUSFARound(first.personnel,first.book,first.market)).toEqual(first);
 const cleared=resolveUSFACompensation(first.market,'p0','user','draft-adjustment-2027-p0-user'),out=advanceUSFARound(first.personnel,first.book,cleared);
 expect(out.blocked).toEqual([]);expect(out.market.round).toBe(1);expect(out.personnel.players.p0!.teamId).toBe('user');expect(out.market.decisions.some(d=>d.kind==='compensationResolved'&&d.receiptId==='draft-adjustment-2027-p0-user')).toBe(true);
});
it('replays the full original 16 negotiation rounds identically after JSON resume and never overspends',()=>{
 const run=(resume:boolean)=>{let p=state(5),b=emptyUSAnnualContractBook(),m=market(p);for(let n=0;n<16;n++){
   const out=advanceUSFARound(p,b,m);p=out.personnel;b=out.book;m=out.market;
   if(resume&&n===5)[p,b,m]=JSON.parse(JSON.stringify([p,b,m]));
  }return {p,b,m};};
 const a=run(false),b=run(true);expect(a).toEqual(b);expect(a.m.closed).toBe(true);expect(a.m.round).toBe(16);expect(a.m.order.every(id=>a.m.talks[id]!.signed||a.m.talks[id]!.unsigned)).toBe(true);
 for(const budget of Object.values(a.m.budgets)){expect(budget.cashUSD).toBeGreaterThanOrEqual(0);expect(Object.values(budget.committedPayroll).every(v=>v<=budget.payrollLimitUSD)).toBe(true);}
});
it('keeps an accepted full-roster offer pending until a real DFA creates its place',()=>{
 const s=state(),book=emptyUSAnnualContractBook();let m=market(s);m.talks.p0!.interest={};
 m=submitUSFAOffer(m,'p0','user',{years:4,annualUSD:30_000_000,bonusUSD:0,noTrade:false});
 for(let i=0;i<40;i++){
  const id='owned'+i;s.players[id]={...structuredClone(s.players.p0!),id,teamId:'user',status:'active'};s.identities[id]=createUSIdentity('full',id);s.careers[id]=structuredClone(s.careers.p0!);s.contracts[id]={clubId:'user',kind:'major',signedYear:2026,majorSalaryGuaranteed:false,salaries:[{year:2026,majorUSD:780000,minorWeeklyUSD:0,minorAnnualUSD:127100}],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false};s.rights.user!.push(id);s.reserve40.user!.push(id);
 }
 const held=advanceUSFARound(s,book,m);expect(held.blocked).toEqual([{id:'p0',clubId:'user',reason:'roster40'}]);expect(held.market.talks.p0!.offers.user).toEqual(m.talks.p0!.offers.user);expect(held.market.round).toBe(0);expect(advanceUSFARound(s,book,JSON.parse(JSON.stringify(held.market)))).toEqual(held);
 const orgs=Object.fromEntries(['user','cpu','former'].map(c=>[c,{MLB:[],AAA:c==='user'?[...s.rights.user!]:[],AA:[],'High-A':[],A:[],Rookie:[]}]));
 const dfa=applyUSRosterTransaction(s,orgs,emptyUSRosterTransactionBook(),{requestId:'make-room',date:'2026-11-10',id:'owned0',kind:'designate'},{year:2026,regularOpening:'2026-03-26',regularClosing:'2026-09-27',payrollObservedThrough:'2026-11-09',registrationObservedThrough:'2026-09-27',offseason:true,trainingReserveClubIds:[],twoWayQualifiedIds:[],facts:{role:'position',injured:false,majorServiceDays:0,optionYearsUsed:0,optionYearChargedThisSeason:false,fullProfessionalSeasons:0,assignmentsThisSeason:0,daysSinceLastOption:null,previousOutrights:0,superTwoLastSeason:false}});
 const signed=advanceUSFARound(dfa.personnel,book,held.market);expect(signed.blocked).toEqual([]);expect(signed.personnel.reserve40.user).toHaveLength(40);expect(signed.personnel.reserve40.user).toContain('p0');expect(signed.personnel.rights.user).toContain('owned0');expect(signed.personnel.contracts.owned0).toBeDefined();
});
