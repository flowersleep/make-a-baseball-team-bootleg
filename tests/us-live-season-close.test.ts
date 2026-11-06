import {beforeAll,expect,it} from 'vitest';
import {developmentClass,US_LEVELS} from '../src/leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../src/leagues/us/identity';
import type {USPersonnel} from '../src/leagues/us/personnel';
import {emptyUSAnnualContractBook} from '../src/leagues/us/annual-contracts';
import {registrationLedger,registerDay} from '../src/leagues/us/service-ledger';
import {emptyBat} from '../src/league/state';
import {closeUSLiveSeason,type USLiveSeasonCloseInput} from '../src/leagues/us/live-season-close';
import type {USSeason} from '../src/leagues/us/season';
import type {Player} from '../src/model/types';
let source:Player;
beforeAll(()=>{source=developmentClass('live-close',2026,0)[0]!;});
function fixture():USLiveSeasonCloseInput {
 const p=structuredClone(source);p.id='p';p.teamId='club';p.status='active';p.proSince=2026;p.birthday='2006-01-01';p.contract=null;p.career=[];
 const identity=createUSIdentity('live-close',p.id);applyUSIdentity(p,identity);
 const personnel:USPersonnel={players:{p},identities:{p:identity},careers:{p:{signedAge:20,professionalSeasons:[],majorContractStartYears:[2026],service:[],hasMajorExperience:false,continuousClubSince:2026}},contracts:{p:{clubId:'club',kind:'major',signedYear:2026,majorSalaryGuaranteed:false,salaries:[{year:2026,majorUSD:780000,minorWeeklyUSD:0,minorAnnualUSD:63600}],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false}},rights:{club:['p'],other:[]},reserve40:{club:['p'],other:[]}};
 const registration=registrationLedger('2026-03-26','2026-03-27');registerDay(registration,'2026-03-26',{p:'active'});registerDay(registration,'2026-03-27',{p:'active'});
 const bat={...emptyBat(),g:1,pa:4,ab:4,h:1},line={teamId:'club',days:2,lost:0,bat,pit:null};
 // Focused close-transaction fixture. Full-size source-engine seasons are tested separately.
 const season:USSeason={seed:'live-close',year:2026,clubs:[{id:'club',league:'A',division:'east'},{id:'other',league:'B',division:'west'}],players:personnel.players,organizations:{club:Object.fromEntries(US_LEVELS.map(l=>[l,l==='MLB'?['p']:[]])) as USSeason['organizations'][string]},schedule:[{id:'g',date:'2026-03-26',round:0,level:'MLB',home:'club',away:'other'}],next:1,scores:[{id:'g',date:'2026-03-26',level:'MLB',home:'club',away:'other',hs:1,as:0,innings:9}],arms:{},rotation:{},lines:{MLB:{p:line},AAA:{},AA:{},'High-A':{},A:{},Rookie:{}},reserve40:personnel.reserve40,twoWayQualified:[],registration,postseason:{version:1,seed:'live-close',year:2026,seeds:{A:[],B:[]},calendar:{} as never,eligibility:{cutoff:'2026-08-31',clubs:{}},series:[],scores:[],lines:{p:{...line,days:0}},arms:{},rotation:{},worldHomeDecision:null,champion:'club'}};
 return {season,personnel,book:emptyUSAnnualContractBook(),careerFacts:{p:{majorAppearance:true,professionalActiveDays:2,professionalInjuredDays:0,minorActiveDays:0,minorInjuredDays:0,minorDevelopmentDays:0,restrictedForRefusalDays:0,entireSeasonMajorList:true}},winterFacts:{p:{lostDays:0,thirdSquadDays:0}}};
}
it('atomically connects actual service, real major/postseason records, source winter and pending user contracts',()=>{
 const input=fixture(),before=JSON.stringify(input),out=closeUSLiveSeason(input);
 expect(out.personnel.careers.p!.service).toEqual([{year:2026,days:2,basis:'recorded'}]);expect(out.personnel.players.p!.career).toHaveLength(1);expect(out.personnel.players.p!.post).toHaveLength(1);expect(out.annualResults.players[0]).toMatchObject({id:'p',level:'MLB',days:2});
 expect(out.offseasonSession.stage).toBe('contracts');expect(out.offseasonSession.plans[0]!.status).toBe('preArbitration');expect(out.offseasonSession.decisions.p).toBeUndefined();expect(out.personnel.contracts.p!.salaries.some(r=>r.year===2027)).toBe(false);
 expect(out.financialPending).toEqual(['payroll','economy']);expect(out.book.closedSeasons).toEqual([2026]);expect(JSON.stringify(input)).toBe(before);
 expect(()=>closeUSLiveSeason({...input,personnel:out.personnel,book:out.book})).toThrow();
 expect(closeUSLiveSeason(JSON.parse(JSON.stringify(input)))).toEqual(out);
});
it('refuses missing actual activity, unfinished competitions and ambiguous duplicate close without a partial mutation',()=>{
 const input=fixture(),before=JSON.stringify(input);
 expect(()=>closeUSLiveSeason({...input,winterFacts:{}})).toThrow();expect(()=>closeUSLiveSeason({...input,careerFacts:{}})).toThrow();
 const unfinished=structuredClone(input);unfinished.season.postseason!.champion=null;expect(()=>closeUSLiveSeason(unfinished)).toThrow();
 const minor=structuredClone(input);minor.season.schedule.push({id:'minor',date:'2026-03-26',round:0,level:'AAA',home:'club',away:'other'});minor.season.scores.push({id:'minor',date:'2026-03-26',level:'AAA',home:'club',away:'other',hs:1,as:0,innings:9});minor.season.next++;expect(()=>closeUSLiveSeason(minor)).toThrow();
 expect(JSON.stringify(input)).toBe(before);
});
it('accepts explicit reserve training growth facts while keeping reserve service and appearances zero',()=>{
 const input=fixture();input.season.registration=registrationLedger('2026-03-26','2026-03-27');registerDay(input.season.registration,'2026-03-26',{p:'minor'});registerDay(input.season.registration,'2026-03-27',{p:'minor'});input.season.lines.MLB={};input.season.postseason!.lines={};input.careerFacts.p={majorAppearance:false,professionalActiveDays:0,professionalInjuredDays:0,minorActiveDays:0,minorInjuredDays:0,minorDevelopmentDays:0,restrictedForRefusalDays:0,entireSeasonMajorList:false};input.winterFacts.p={lostDays:0,thirdSquadDays:2};
 const out=closeUSLiveSeason(input);expect(out.personnel.careers.p!.service[0]!.days).toBe(0);expect(out.personnel.careers.p!.hasMajorExperience).toBe(false);expect(out.personnel.players.p!.career).toEqual([]);expect(out.careerRecords.p!.minorContractSeason).toBe(false);
});
