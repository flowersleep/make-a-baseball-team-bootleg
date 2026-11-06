import {expect,it} from 'vitest';
import {usArrivalFixture} from './fixtures/us-arrival';
import {previewUSArrivalContract,proposeUSArrivalContract,stageUSArrivalContract,usArrivalIncomingBlocks} from '../src/leagues/us/arrival-contract';
import {US_LEVELS} from '../src/leagues/us/player-supply';
import {createUSArrivalSigningGate,approveUSArrivalContract} from '../src/leagues/us/live-arrival-market';
import {openUSFreeAgency,submitUSFAOffer,advanceUSFARound} from '../src/leagues/us/free-agency';
import {emptyUSAnnualContractBook} from '../src/leagues/us/annual-contracts';
it('creates a legal A-fit contract/roster projection without signing or moving anyone in the source',()=>{
 const {s,signing}=usArrivalFixture(),before=JSON.stringify(s),view=previewUSArrivalContract(s,signing),plan=proposeUSArrivalContract(s,signing),out=stageUSArrivalContract(s,signing,plan,'review:1');
 expect(view.personnel.rights.club).toHaveLength(175);expect(out.blocked).toEqual([]);expect(out.organizations.club!.MLB).toHaveLength(26);expect(US_LEVELS.flatMap(l=>out.organizations.club![l])).toHaveLength(175);
 expect(new Set(US_LEVELS.flatMap(l=>out.organizations.club![l])).size).toBe(175);expect(JSON.stringify(s)).toBe(before);expect(s.personnel.contracts[signing.id]).toBeUndefined();
 expect(out.transactions.events.some(e=>e.id===signing.id&&['activateNewContract','option'].includes(e.kind))).toBe(true);
 expect(out.transactions.events.filter(e=>e.kind==='minorTransfer').every(e=>e.fromLevel!=='MLB'&&e.toLevel!=='MLB')).toBe(true);
});
it('rejects a stale contract date or a missing player instead of creating administrative history',()=>{
 const {s,signing}=usArrivalFixture();expect(()=>previewUSArrivalContract(s,{...signing,contract:{...signing.contract,signedOn:'2027-04-30'}})).toThrow();
 const plan=proposeUSArrivalContract(s,signing);plan.organizations.Rookie.pop();expect(()=>stageUSArrivalContract(s,signing,plan,'review:1')).toThrow();
});
it('keeps the user offer unsigned through save/load until an explicit roster selection, then commits the whole assignment',()=>{
 const {s,signing}=usArrivalFixture(),id=signing.id,annual=emptyUSAnnualContractBook();
 s.playing!.freeAgency={assignmentReviews:{},arrivalSerial:0} as NonNullable<typeof s.playing>['freeAgency'];
 let market=openUSFreeAgency(s.personnel,annual,{seed:s.seed,year:2027,userClubId:'club',openingDate:'2026-11-06',formerClubs:{[id]:{clubId:'club',continuousClubSince:2026}},freeAgentContractKinds:{[id]:'major'},budgets:{club:{cashUSD:10_000_000,payrollLimitUSD:125_000_000,committedPayroll:{}}},compensation:{[id]:{club:{status:'clear'}}}});
 market.assignmentRequired=true;market.notBefore=s.date;market.talks[id]!.interest={};market.talks[id]!.floor=1_000_000;
 market=submitUSFAOffer(market,id,'club',{years:1,annualUSD:45_000_000,bonusUSD:1000,noTrade:false});
 const gate1=createUSArrivalSigningGate(s),held=advanceUSFARound(s.personnel,annual,market,gate1.gate);s.offseason.market=held.market;
 expect(held.blocked[0]?.reason).toBe('assignment');expect(s.personnel.contracts[id]).toBeUndefined();expect(s.winter!.organizations.club!.MLB).toHaveLength(25);
 s.playing!.freeAgency=JSON.parse(JSON.stringify(s.playing!.freeAgency));
 const review=Object.values(s.playing!.freeAgency!.assignmentReviews)[0]!;
 approveUSArrivalContract(s,review.id,review.plan.organizations.MLB);
 const gate2=createUSArrivalSigningGate(s),accepted=advanceUSFARound(s.personnel,annual,held.market,gate2.gate);
 expect(accepted.blocked).toEqual([]);s.personnel=accepted.personnel;s.offseason.market=accepted.market;s.placements={};gate2.commit();
 expect(s.winter!.organizations.club!.MLB).toHaveLength(26);expect(s.personnel.contracts[id]!.signedOn).toBe(s.date);expect(s.playing!.freeAgency!.assignmentReviews[review.id]!.status).toBe('signed');
 expect(s.winter!.transactions.events.filter(e=>e.id===id&&e.kind==='activateNewContract')).toHaveLength(1);
});
it('A-legal checks the incoming player before any current player is moved',()=>{
 const {s,signing}=usArrivalFixture(),plan=proposeUSArrivalContract(s,signing),incoming=signing.id,swap=plan.organizations.AAA.find(id=>s.personnel.reserve40.club!.includes(id))!;
 plan.organizations.MLB=plan.organizations.MLB.map(id=>id===incoming?swap:id);plan.organizations.AAA=plan.organizations.AAA.map(id=>id===swap?incoming:id);
 s.personnel.careers[incoming]!.service=[{year:2026,days:172,basis:'recorded'},{year:2025,days:172,basis:'recorded'},{year:2024,days:172,basis:'recorded'},{year:2023,days:172,basis:'recorded'},{year:2022,days:172,basis:'recorded'}];
 const before=JSON.stringify(s);expect(usArrivalIncomingBlocks(s,signing,plan)).toEqual(['consent']);expect(JSON.stringify(s)).toBe(before);
});
it('rejects roster edits during filed waivers and clears obsolete approval evidence after a legal edit',()=>{
 const {s,signing}=usArrivalFixture();s.playing!.freeAgency={assignmentReviews:{},arrivalSerial:0} as NonNullable<typeof s.playing>['freeAgency'];
 const gate=createUSArrivalSigningGate(s);expect(gate.gate(signing)).toBe(false);
 const r=Object.values(s.playing!.freeAgency!.assignmentReviews)[0]!,id=r.plan.organizations.AAA[0]!;
 r.notices[id]={id,clubId:s.userClub,level:'AA',noticeAt:'2027-05-01T12:00:00Z',respondsOn:'2027-05-02'};r.clearances[id]={consentId:'old'};
 s.winter!.rosterJobs={pending:{reviewId:r.id,stage:'waivers'} as never};
 expect(()=>approveUSArrivalContract(s,r.id,r.plan.organizations.MLB)).toThrow();expect(r.approvedOn).toBeUndefined();
 s.winter!.rosterJobs={};approveUSArrivalContract(s,r.id,r.plan.organizations.MLB);
 expect(r.notices[id]).toBeUndefined();expect(r.clearances[id]).toBeUndefined();expect(r.noticeHistory).toHaveLength(1);
});
it('A-legal withdraws only the CPU bid when the incoming player needs waivers',()=>{
 const {s,signing}=usArrivalFixture(),id=signing.id,org=s.winter!.organizations.club!,replacement=org.AAA.find(pid=>s.personnel.reserve40.club!.includes(pid))!;
 org.MLB.push(replacement);org.AAA=org.AAA.filter(pid=>pid!==replacement);s.userClub='user';s.personnel.players[id]!.scouting.current=20;
 for(const key of Object.keys(s.personnel.players[id]!.scouting.tools))s.personnel.players[id]!.scouting.tools[key as keyof typeof s.personnel.players[string]['scouting']['tools']]=20;
 s.personnel.careers[id]!.professionalSeasons=[2022,2023,2024,2025,2026];
 for(const y of [2024,2025,2026])s.records.administration[y]={[id]:{year:y,optionYearUsed:true}} as never;
 s.playing!.freeAgency={assignmentReviews:{},arrivalSerial:0} as NonNullable<typeof s.playing>['freeAgency'];
 s.offseason.market={talks:{[id]:{offers:{club:{years:1,annualUSD:780000,bonusUSD:0,noTrade:false},another:{years:1,annualUSD:780000,bonusUSD:0,noTrade:false}},interest:{club:{},another:{}}}},decisions:[],round:20} as unknown as typeof s.offseason.market;
 const before=JSON.stringify({p:s.personnel,org:s.winter!.organizations}),gate=createUSArrivalSigningGate(s);
 expect(gate.gate(signing)).toBe(false);expect(gate.commit().withdrawn).toBe(true);expect(s.offseason.market!.talks[id]!.offers.club).toBeUndefined();expect(s.offseason.market!.talks[id]!.offers.another).toBeDefined();
 expect(Object.values(s.playing!.freeAgency!.assignmentReviews)[0]!.withdrawal).toBe('A-legal');expect(JSON.stringify({p:s.personnel,org:s.winter!.organizations})).toBe(before);
});
