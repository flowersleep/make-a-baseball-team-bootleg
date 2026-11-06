import {expect,it} from 'vitest';
import {createUSLiveSeasonAdministration,advanceUSLiveSeasonAdministration,advanceUSLivePayrollThrough,usClubActiveOn,liveUSCareerYearFacts,assertUSLiveSeasonAdministration} from '../src/leagues/us/live-season-administration';
import {registrationLedger,playerYearService} from '../src/leagues/us/service-ledger';
import {advanceUSRegistration,type USSeason} from '../src/leagues/us/season';
import type {USPersonnel} from '../src/leagues/us/personnel';
import type {USM1Postseason} from '../src/leagues/us/minor-postseason';
import type {USHistoricalMinorPostseason} from '../src/leagues/us/historical-minor-postseason';
import {US_LEVELS} from '../src/leagues/us/player-supply';
import {developmentClass} from '../src/leagues/us/player-supply';
import {emptyUSRosterTransactionBook} from '../src/leagues/us/roster-transactions';

function fixture(){
 const source=developmentClass('daily-administration',2025,0)[0]!,ids=['a','b','reserve'];
 const s={seed:'daily-administration',year:2026,clubs:ids.map(id=>({id})),players:{},organizations:{},schedule:[],next:0,scores:[],arms:{},rotation:{},lines:Object.fromEntries(US_LEVELS.map(l=>[l,{}])),reserve40:{},twoWayQualified:[],majorParticipants:['a','b'],trainingReserve:['reserve'],registration:registrationLedger('2026-03-26','2026-09-27')} as unknown as USSeason;
 const personnel={players:s.players,rights:{},contracts:{},careers:{},reserve40:s.reserve40,identities:{}} as USPersonnel,entries:Record<string,{firstSignedOn:string}>={};
 for(const club of ids){s.organizations[club]={MLB:[],AAA:[],AA:[],'High-A':[],A:[],Rookie:[]};s.reserve40[club]=[];personnel.rights[club]=[];
  for(const level of US_LEVELS){const id=club+':'+level;s.players[id]={...structuredClone(source),id,status:'active',teamId:club};s.organizations[club]![level].push(id);personnel.rights[club]!.push(id);entries[id]={firstSignedOn:'2025-07-15'};
   if(level==='MLB')s.reserve40[club]!.push(id);
   personnel.contracts[id]={clubId:club,kind:level==='MLB'?'major':'minor',signedYear:2026,majorSalaryGuaranteed:false,salaries:[{year:2026,majorUSD:780000,minorAnnualUSD:127100,minorWeeklyUSD:1210}],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false};
  }
 }
 for(const level of US_LEVELS){const from=level==='MLB'?'03-26':level==='Rookie'?'06-01':'04-01',through=level==='MLB'?'09-27':level==='Rookie'?'08-31':'09-20';
  for(const d of [from,through])s.schedule.push({id:level+d,round:0,level,date:'2026-'+d,home:'a',away:'b'});
 }
 return {s,personnel,entries};
}
it('records E1 reserve training separately from professional activity and major service',()=>{
 const {s,personnel,entries}=fixture(),a=createUSLiveSeasonAdministration(2026);
 advanceUSLiveSeasonAdministration(s,personnel,entries,a,'2026-04-02');advanceUSRegistration(s,'2026-04-02');
 expect(a.activity['reserve:MLB']).toEqual({professionalActiveDays:0,minorActiveDays:0,thirdDays:8});
 expect(a.activity['a:MLB']).toEqual({professionalActiveDays:8,minorActiveDays:0,thirdDays:0});
 expect(a.activity['reserve:AAA']).toEqual({professionalActiveDays:2,minorActiveDays:2,thirdDays:0});
 expect(a.activity['reserve:Rookie']).toBeUndefined();
 expect(playerYearService(s.registration,'reserve:MLB').service.days).toBe(0);
 expect(a.payroll.players['reserve:MLB']![0]!.level).toBe('Reserve');
 expect(a.payroll.players['reserve:Rookie']![0]!.level).toBe('Rookie');
 assertUSLiveSeasonAdministration(a,s);
 const facts=liveUSCareerYearFacts(s,personnel,a);expect(facts['reserve:MLB']!.minorDevelopmentDays).toBe(0);expect(facts['reserve:MLB']!.professionalActiveDays).toBe(0);
});
it('can resume daily activity and payroll exactly, refuses backwards time, and clips signing dates',()=>{
 const {s,personnel,entries}=fixture(),a=createUSLiveSeasonAdministration(2026);entries['a:AAA']={firstSignedOn:'2026-04-02'};
 advanceUSLiveSeasonAdministration(s,personnel,entries,a,'2026-04-01');const copy=structuredClone({s,personnel,entries,a});
 advanceUSLiveSeasonAdministration(s,personnel,entries,a,'2026-04-03');advanceUSLiveSeasonAdministration(copy.s,copy.personnel,copy.entries,copy.a,'2026-04-03');
 expect(copy.a).toEqual(a);expect(a.activity['a:AAA']!.minorActiveDays).toBe(2);
 const before=JSON.stringify(a);advanceUSLiveSeasonAdministration(s,personnel,entries,a,'2026-04-03');expect(JSON.stringify(a)).toBe(before);
 expect(()=>advanceUSLiveSeasonAdministration(s,personnel,entries,a,'2026-04-02')).toThrow();
});
it('retains designated Major salary without fabricating active-list playing days',()=>{
 const {s,personnel,entries}=fixture(),a=createUSLiveSeasonAdministration(2026),id='a:MLB';
 advanceUSLiveSeasonAdministration(s,personnel,entries,a,'2026-04-02');
 // A roster transaction observes both clocks through the preceding date.
 advanceUSRegistration(s,'2026-04-02');
 s.rosterTransactions=emptyUSRosterTransactionBook();s.rosterTransactions.designated[id]={clubId:'a',from:'2026-04-03',deadline:'2026-04-10',requestId:'dfa-test'};
 s.organizations.a!.MLB=[];s.reserve40.a=[];
 const before=a.activity[id]!.professionalActiveDays;
 advanceUSLiveSeasonAdministration(s,personnel,entries,a,'2026-04-05');
 expect(a.activity[id]!.professionalActiveDays).toBe(before);
 expect(a.payroll.players[id]!.at(-1)).toMatchObject({through:'2026-04-05',level:'MLB',employment:'active',majorUSD:780000});
 const saved=JSON.stringify(a.activity);advanceUSLivePayrollThrough(s,personnel,entries,a,'2026-04-06',{},s.rosterTransactions.designated);
 expect(JSON.stringify(a.activity)).toBe(saved);expect(a.payroll.players[id]!.at(-1)!.through).toBe('2026-04-06');
});
it('observes only the requested offseason salary interval without adding roster or service facts',()=>{
 const {s,personnel,entries}=fixture(),a=createUSLiveSeasonAdministration(2026);
 advanceUSLiveSeasonAdministration(s,personnel,entries,a,'2026-04-02');const activity=JSON.stringify(a.activity),registration=JSON.stringify(s.registration);
 advanceUSLivePayrollThrough(s,personnel,entries,a,'2026-11-02');expect(a.through).toBe('2026-11-02');expect(a.payroll.through).toBe('2026-11-02');
 expect(JSON.stringify(a.activity)).toBe(activity);expect(JSON.stringify(s.registration)).toBe(registration);
 personnel.contracts['a:AAA']!.salaries[0]!.year=2027;
 expect(()=>advanceUSLivePayrollThrough(s,personnel,entries,a,'2026-11-03')).toThrow();expect(a.through).toBe('2026-11-02');
});
it('uses documented current-offseason T0 training for a signed next-year minor contract only',()=>{
 const {s,personnel,entries}=fixture(),a=createUSLiveSeasonAdministration(2026);
 advanceUSLiveSeasonAdministration(s,personnel,entries,a,'2026-04-02');advanceUSLivePayrollThrough(s,personnel,entries,a,'2026-11-02');
 const c=personnel.contracts['a:AAA']!;c.signedYear=2027;c.signedOn='2026-11-03';c.salaries[0]!.year=2027;
 const major=personnel.contracts['a:MLB']!;major.signedYear=2027;major.signedOn='2026-11-03';major.salaries[0]!.year=2027;
 advanceUSLivePayrollThrough(s,personnel,entries,a,'2026-11-05');
 expect(a.payroll.players['a:AAA']!.at(-1)).toMatchObject({from:'2026-11-03',through:'2026-11-05',trainingOnly:true,majorUSD:0,minorAnnualUSD:0,minorWeeklyUSD:0,firstSignedOn:'2026-11-03'});
 expect(a.payroll.players['a:MLB']!.at(-1)!.employment).toBe('unpaid');
});
it('rejects reconstructing missed daily records after games have already been played',()=>{
 const {s,personnel,entries}=fixture(),a=createUSLiveSeasonAdministration(2026);s.scores.push({id:'already-played',date:'2026-04-01',level:'MLB',home:'a',away:'b',hs:1,as:0,innings:9});
 expect(()=>advanceUSLiveSeasonAdministration(s,personnel,entries,a,'2026-04-02')).toThrow();expect(a.through).toBeNull();
});
it('includes rest days before and between M1 rounds but stops after elimination',()=>{
 const {s}=fixture();s.minorPostseasons={AAA:{champion:null,series:[{high:'a',low:'b',winner:null}]} as unknown as USM1Postseason};
 expect(usClubActiveOn(s,'a','AAA','2026-09-21')).toBe(true);expect(usClubActiveOn(s,'reserve','AAA','2026-09-21')).toBe(false);
 s.minorPostseasons.AAA!.series[0]!.winner='a';expect(usClubActiveOn(s,'a','AAA','2026-09-24')).toBe(true);expect(usClubActiveOn(s,'b','AAA','2026-09-24')).toBe(false);
 s.minorPostseasons.AAA!.champion='a';expect(usClubActiveOn(s,'a','AAA','2026-09-28')).toBe(false);
});
it('keeps historical AAA champions active while waiting for the national final',()=>{
 const {s}=fixture(),post={leagues:{112:{level:'AAA',kind:'tripleA',champion:'a',series:[{high:'a',low:'b',winner:'a'}]}},national:null} as unknown as USHistoricalMinorPostseason;
 expect(usClubActiveOn(s,'a','AAA','2026-09-25',post)).toBe(true);expect(usClubActiveOn(s,'b','AAA','2026-09-25',post)).toBe(false);
 post.national={winner:'a'} as NonNullable<USHistoricalMinorPostseason['national']>;expect(usClubActiveOn(s,'a','AAA','2026-09-27',post)).toBe(false);
});
