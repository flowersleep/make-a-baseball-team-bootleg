import {beforeAll,expect,it} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../src/leagues/us/identity';
import {validatePersonnel,type USPersonnel,type USDContract} from '../src/leagues/us/personnel';
import {registrationLedger,registerDay} from '../src/leagues/us/service-ledger';
import {finalizeUSCareerYear,restoreUSProfessionalExperienceSeasons,type USCareerYearFacts,type USCareerYearRecords} from '../src/leagues/us/annual-career';
import {emptyUSAnnualContractBook,planUSAnnualContracts,applyUSAnnualContractDecisions,firstUSMinorTerm,returningUSMinorTerm,creditUSMinorContractTerms,proposeUSControlledRenewal,usReserveSalaryFloors,signUSAnnualFreeAgent} from '../src/leagues/us/annual-contracts';
import {autoRenewUSHistoricalContracts} from '../src/leagues/us/historical-contracts';
import {archiveUSAnnualResults} from '../src/leagues/us/annual-results';
import {emptyBat,emptyPit} from '../src/league/state';
import {batterWar,leagueContext} from '../src/league/stats';
import type {Player} from '../src/model/types';
let source:Player;
beforeAll(()=>{source=developmentClass('annual-fixture',2020,0).find(p=>p.role!=='SP'&&p.role!=='RP')??developmentClass('annual-fixture',2020,0)[0]!;});
function fixture(days:number[],year=2026,kind:'major'|'minor'='major'):USPersonnel {
 const p=structuredClone(source);p.id='p';p.teamId='club';p.status='active';p.proSince=year-days.length+1;p.birthday='2000-04-01';p.contract=null;p.career=[];p.scouting.current=60;
 const identity=createUSIdentity('annual-fixture',p.id);applyUSIdentity(p,identity);
 return {players:{p},identities:{p:identity},careers:{p:{signedAge:20,professionalSeasons:[],majorContractStartYears:kind==='major'?[p.proSince]:[],service:days.map((n,i)=>({year:p.proSince+i,days:n,basis:'recorded'})),hasMajorExperience:false,continuousClubSince:p.proSince}},contracts:{p:{clubId:'club',kind,signedYear:year,salaries:[{year,majorUSD:780000,minorWeeklyUSD:1250,...(kind==='major'?{minorAnnualUSD:127100}:{})}],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false}},rights:{club:['p']},reserve40:{club:kind==='major'?['p']:[]}};
}
const facts=(change:Partial<USCareerYearFacts>={}):USCareerYearFacts=>({majorAppearance:false,professionalActiveDays:0,professionalInjuredDays:0,minorActiveDays:0,minorInjuredDays:0,minorDevelopmentDays:0,restrictedForRefusalDays:0,entireSeasonMajorList:false,...change});

it('settles actual service once, credits under-20 option days, and does not invent appearances',()=>{
 const s=fixture([172,70,0]),l=registrationLedger('2026-01-01','2026-01-20');s.careers.p!.service[2]!.basis='bootstrapEstimate';s.careers.p!.service[2]!.days=70;
 for(let i=1;i<=20;i++)registerDay(l,`2026-01-${String(i).padStart(2,'0')}`,{p:i<=19?'optioned':'active'});
 const before=JSON.stringify(s),f=facts({professionalActiveDays:20,minorActiveDays:19});
 const result=finalizeUSCareerYear(s,l,{p:f});
 expect(result.records.p).toMatchObject({majorServiceDays:20,majorListDays:1,optionedDays:19,optionYearUsed:false,fullProfessionalSeason:false,minorContractSeason:true});
 expect(result.personnel.careers.p!.service[2]).toEqual({year:2026,days:20,basis:'recorded'});
 expect(result.personnel.careers.p!.hasMajorExperience).toBe(false);expect(JSON.stringify(s)).toBe(before);
 expect(finalizeUSCareerYear(result.personnel,l,{p:f}).personnel).toEqual(result.personnel);
 const wrong=structuredClone(result.personnel);wrong.careers.p!.service[2]!.days=21;
 expect(()=>finalizeUSCareerYear(wrong,l,{p:f})).toThrow();
});
it('refuses unfinished/gapped service evidence and missing daily-list facts atomically',()=>{
 const s=fixture([0]),l=registrationLedger('2026-01-01','2026-01-20');registerDay(l,'2026-01-01',{p:'minor'});
 expect(()=>finalizeUSCareerYear(s,l,{p:facts()})).toThrow();
 l.through=l.closing;l.players.p![0]!.through=l.closing;
 expect(()=>finalizeUSCareerYear(s,l,{})).toThrow();
 l.players.p!.push({from:'2026-01-20',through:'2026-01-20',status:'active'});
 expect(()=>finalizeUSCareerYear(s,l,{p:facts()})).toThrow();
});
it('classifies arbitration from annual service and keeps existing multiyear salary/clauses unchanged',()=>{
 const s=fixture([172,172,172]),book=emptyUSAnnualContractBook();
 const p=planUSAnnualContracts(s,book,2026)[0]!;
 expect(p).toMatchObject({status:'arbitration',arbitration:{year:2027,yearIndex:0,superTwo:false},proposal:{majorUSD:4_500_000,years:1}});
 s.contracts.p!.salaries.push({year:2027,majorUSD:9999999,minorWeeklyUSD:1500,minorAnnualUSD:127100});s.contracts.p!.noTrade=true;
 const out=applyUSAnnualContractDecisions(s,book,2026,[{id:'p',action:'keep'}]);
 expect(out.personnel.contracts.p).toEqual(s.contracts.p);expect(out.book.arbitration.p).toEqual([{year:2027,yearIndex:0,superTwo:false}]);
 expect(()=>applyUSAnnualContractDecisions(out.personnel,out.book,2026,[{id:'p',action:'keep'}])).toThrow();
});
it('builds the league-wide Super Two class, retains its acquired right, and stores its price index',()=>{
 const s=fixture([172,172,150]),original=structuredClone(s);
 for(let i=1;i<5;i++){
  const id='p'+i;s.players[id]={...structuredClone(original.players.p!),id};s.identities[id]=createUSIdentity('annual',id);s.careers[id]={...structuredClone(original.careers.p!),service:[{year:2024,days:172,basis:'recorded'},{year:2025,days:172,basis:'recorded'},{year:2026,days:100-i,basis:'recorded'}]};s.contracts[id]=structuredClone(original.contracts.p!);s.rights.club!.push(id);s.reserve40.club!.push(id);
 }
 const book=emptyUSAnnualContractBook(),plans=planUSAnnualContracts(s,book,2026);
 expect(plans.find(p=>p.id==='p')).toMatchObject({status:'arbitration',arbitration:{superTwo:true,yearIndex:0},proposal:{majorUSD:3_000_000}});
 expect(plans.filter(p=>p.status==='preArbitration')).toHaveLength(4);
 book.arbitration.p=[{year:2026,superTwo:true,yearIndex:0}];s.careers.p!.service[2]!.days=1;
 expect(planUSAnnualContracts(s,book,2026).find(p=>p.id==='p')).toMatchObject({status:'arbitration',arbitration:{superTwo:true,yearIndex:1},proposal:{majorUSD:6_000_000}});
});
it('applies actual salary-cut floors and rejects a low renewal without changing ownership',()=>{
 const s=fixture([172,172,172]),book=emptyUSAnnualContractBook(),plan=planUSAnnualContracts(s,book,2026)[0]!;
 const cut={previousMajorUSD:10_000_000,twoYearsPriorMajorUSD:14_000_000,previousMinorUSD:400_000};
 expect(usReserveSalaryFloors(cut)).toEqual({majorUSD:9_800_000,minorAnnualUSD:200_000});
 const c=proposeUSControlledRenewal(s,plan,cut,{signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false});
 expect(c.salaries[0]).toMatchObject({majorUSD:9_800_000,minorAnnualUSD:200_000});
 const before=JSON.stringify([s,book]);c.salaries[0]!.majorUSD=9_799_999;
 expect(()=>applyUSAnnualContractDecisions(s,book,2026,[{id:'p',action:'renew',contract:c,salaryCut:cut}])).toThrow();expect(JSON.stringify([s,book])).toBe(before);
});
it('uses approved C4 last-band percentages for later eligible arbitration winters',()=>{
 for(const superTwo of [false,true]){
  const s=fixture([172,172,172,70,70,70]),book=emptyUSAnnualContractBook();
  book.arbitration.p=Array.from({length:5},(_,i)=>({year:2022+i,yearIndex:i,superTwo}));
  const p=planUSAnnualContracts(s,book,2026)[0]!;
  expect(p).toMatchObject({status:'arbitration',arbitrationPriceCapped:true,needs:[],arbitration:{yearIndex:5,superTwo},proposal:{majorUSD:superTwo?12_000_000:10_500_000}});
 }
});
it('non-tender and six-service-year expiry release rights and reserve together, while a future salary remains guaranteed',()=>{
 for(const days of [[172,172],[172,172,172,172,172,172]]){
  const s=fixture(days),book=emptyUSAnnualContractBook(),action=days.length===6?'freeAgency':'nonTender';
  const out=applyUSAnnualContractDecisions(s,book,2026,[{id:'p',action}]);
  expect(out.freeAgents).toEqual(['p']);expect(out.personnel.players.p).toMatchObject({teamId:null,status:'freeAgent'});expect(out.personnel.rights.club).toEqual([]);expect(out.personnel.reserve40.club).toEqual([]);expect(out.personnel.contracts.p).toBeUndefined();validatePersonnel(out.personnel);
 }
 const s=fixture([172,172,172,172,172,172]);s.contracts.p!.salaries.push({year:2027,majorUSD:20_000_000,minorWeeklyUSD:1250,minorAnnualUSD:127100});
 expect(planUSAnnualContracts(s,emptyUSAnnualContractBook(),2026)[0]!.status).toBe('signed');
});
it('credits minor terms separately from full professional seasons, obeys refusal exclusion, and renews only after actual term expiry',()=>{
 const s=fixture([0,0,0,0,0,0],2026,'minor'),book=emptyUSAnnualContractBook();book.minorTerms.p=firstUSMinorTerm('2000-01-01','2021-07-15');book.minorTerms.p.creditedYears=[2021,2022,2023,2024,2025];
 const row={...facts({minorActiveDays:1}),year:2026,majorServiceDays:0,majorListDays:0,optionedDays:0,optionYearUsed:false,fullProfessionalSeason:false,minorContractSeason:true};
 const credited=creditUSMinorContractTerms(book,{p:row});expect(credited.minorTerms.p!.creditedYears).toHaveLength(6);expect(planUSAnnualContracts(s,credited,2026)[0]!.status).toBe('minorFreeAgent');
 expect(creditUSMinorContractTerms(credited,{p:row})).toEqual(credited);
 const seven=firstUSMinorTerm('2008-12-01','2026-07-15');expect(seven.seasons).toBe(7);
 expect(()=>returningUSMinorTerm('2027-01-01',3 as 1)).toThrow();
});
it('runs seven historical annual contract cycles with C1/T1, saved arb indexes, pay floors and continuous-club rights',()=>{
 let s=fixture([172],2020),book=emptyUSAnnualContractBook();s.players.p!.birthday='1998-01-01';s.contracts.p!.signedYear=2020;
 for(let year=2020;year<=2026;year++){
  if(!s.careers.p!.service.some(r=>r.year===year))s.careers.p!.service.push({year,days:172,basis:'recorded'});
  ({personnel:s,book}=autoRenewUSHistoricalContracts(s,book,year,{p:1250}));
  expect(s.contracts.p!.salaries.some(r=>r.year===year+1)).toBe(true);
  const restored=JSON.parse(JSON.stringify([s,book]));s=restored[0];book=restored[1];
 }
 expect(book.arbitration.p!.map(r=>r.yearIndex)).toEqual([0,1,2]);
 expect(book.compensation.p).toHaveLength(7);expect(s.contracts.p!.salaries).toHaveLength(4);expect(s.contracts.p!.signingBonusUSD).toBe(0);expect(s.contracts.p!.noTrade).toBe(false);expect(s.careers.p!.continuousClubSince).toBe(2020);
 expect(s.contracts.p!.salaries[0]).toMatchObject({year:2026,majorUSD:15_000_000});
});
it('renews an expired historical minor contract for one evidenced year without inventing an exact signing date',()=>{
 const s=fixture([0,0,0,0,0,0],2026,'minor'),book=emptyUSAnnualContractBook();book.minorTerms.p=firstUSMinorTerm('2000-01-01','2021-07-15');book.minorTerms.p.creditedYears=[2021,2022,2023,2024,2025,2026];
 const out=autoRenewUSHistoricalContracts(s,book,2026,{p:1040});expect(out.book.minorTerms.p).toEqual({startYear:2027,signedOn:null,first:false,seasons:1,creditedYears:[]});expect(out.personnel.contracts.p!.salaries[0]).toMatchObject({year:2027,minorWeeklyUSD:1040});expect(out.personnel.careers.p!.continuousClubSince).toBe(2021);
});
it('preserves an F1-outtrighted major contract outside the 40-man list during historical same-club FA renewal',()=>{
 const s=fixture([172,172,172,172,172,172],2026);s.reserve40.club=[];
 const out=autoRenewUSHistoricalContracts(s,emptyUSAnnualContractBook(),2026,{p:1250});
 expect(out.personnel.contracts.p!.kind).toBe('major');expect(out.personnel.reserve40.club).toEqual([]);expect(out.personnel.rights.club).toEqual(['p']);
});
it('separates X1 short-season experience from the option full-season threshold and excludes activity-free history',()=>{
 const s=fixture([70,0],2026,'minor'),l=registrationLedger('2026-06-01','2026-08-20');
 for(let d=new Date('2026-06-01T00:00:00Z');d<=new Date('2026-08-20T00:00:00Z');d.setUTCDate(d.getUTCDate()+1))registerDay(l,d.toISOString().slice(0,10),{p:'minor'});
 const out=finalizeUSCareerYear(s,l,{p:facts({professionalActiveDays:81,minorActiveDays:81})});
 expect(out.personnel.careers.p!.professionalSeasons).toEqual([]);expect(out.personnel.careers.p!.professionalExperienceSeasons).toEqual([2026]);
 const repaired=restoreUSProfessionalExperienceSeasons(s,[out.records]);expect(repaired.careers.p!.professionalExperienceSeasons).toEqual([2026]);
 const zero={...out.records.p!,year:2025,professionalActiveDays:0,minorActiveDays:0};expect(restoreUSProfessionalExperienceSeasons(s,[{p:zero},out.records]).careers.p!.professionalExperienceSeasons).toEqual([2026]);
});
it('archives actual MLB source WAR for retirement and retains five minor identities without duplicate career insertion',()=>{
 const s=fixture([172]),b={...emptyBat(),g:1,pa:4,ab:4,h:1},minor={...emptyBat(),g:2,pa:8,ab:8,h:4};s.careers.p!.hasMajorExperience=true;
 const lines={MLB:{p:{teamId:'club',days:187,lost:0,bat:b,pit:null}},AAA:{p:{teamId:'club',days:0,lost:0,bat:minor,pit:null}},AA:{},'High-A':{},A:{},Rookie:{}};
 const records:USCareerYearRecords={p:{...facts({majorAppearance:true,professionalActiveDays:187}),year:2026,majorServiceDays:172,majorListDays:187,optionedDays:0,optionYearUsed:false,fullProfessionalSeason:true,minorContractSeason:false}};
 const out=archiveUSAnnualResults(s,2026,lines,records);
 expect(out.personnel.players.p!.career).toHaveLength(1);expect(out.personnel.players.p!.career[0]).toMatchObject({days:172,war:batterWar(b,s.players.p!.position??'DH',leagueContext(b,emptyPit()))});
 expect(out.archive.players.map(r=>r.level)).toEqual(['MLB','AAA']);expect(out.personnel.players.p!.career.some(r=>r.level==='futures')).toBe(false);expect(archiveUSAnnualResults(out.personnel,2026,lines,records).personnel).toEqual(out.personnel);
 expect(s.players.p!.career).toEqual([]);
});
