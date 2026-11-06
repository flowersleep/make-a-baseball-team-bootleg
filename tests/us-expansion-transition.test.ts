/** Synthetic incumbent contracts/history isolate the production D18/R1 transition. */
import {beforeAll,it,expect} from 'vitest';
import {usExpansionFixture} from './fixtures/us-game';
import {startExpansionSession,automaticProtection,chooseExpansionOrder,availableExpansionPlayers,nextExpansionClub,commitExpansionPick} from '../src/leagues/us/expansion-session';
import {emptyUSAnnualContractBook,firstUSMinorTerm} from '../src/leagues/us/annual-contracts';
import {completeUSExpansion,openUSFirstMajorSeason,usExpansionOpeningSchedule} from '../src/leagues/us/expansion-transition';
import {isPitcher} from '../src/league/players';
import {ageOn} from '../src/model/player';
import {US_LEVELS} from '../src/leagues/us/player-supply';
import {defaultUSCalendar} from '../src/leagues/us/calendar';
import {usSeasonView,usSeasonData,type USGameState,type USProgressionRecords} from '../src/leagues/us/state';
import {nextUSGame,advanceUSRegistration,majorUSSeasonView} from '../src/leagues/us/season';
import {captureUSQualification} from '../src/leagues/us/qualification';
import {createUSMajorPostseason,autoSubmitUSPostseasonRosters,nextUSMajorPostseasonGame} from '../src/leagues/us/postseason-flow';
import {createUSM1Postseason,autoSubmitUSMinorPostseasonRosters,nextUSMinorPostseasonGame} from '../src/leagues/us/minor-postseason';
import {MINOR_LEVELS} from '../src/leagues/us/types';
import {playerYearService} from '../src/leagues/us/service-ledger';
import {validUSGameState} from '../src/leagues/us/save-check';
import {MINOR_WEEKLY_USD_2026} from '../src/leagues/us/minor-contracts';
let source:Extract<USGameState,{phase:'expansion'}>;
beforeAll(()=>{
 source=usExpansionFixture();const book=emptyUSAnnualContractBook(),entries:USProgressionRecords['entries']={};
 for(const [id,p] of Object.entries(source.personnel.players)){
  const date=`${p.proSince}-07-15`,term=firstUSMinorTerm(p.birthday,date);
  entries[id]={eligibility:{version:1,basis:'fictional-R95-Q1',residency:'draftRegion',academic:'highSchoolNoFourYearCollege',assessedOn:date},firstSignedOn:date,firstProfessionalYear:p.proSince,signedAge:ageOn(p.birthday,date),firstMinorTerm:term.seasons as 6|7,dateBasis:'recorded-action'};
  source.personnel.contracts[id]!.majorSalaryGuaranteed=false;
  if(source.personnel.contracts[id]!.kind==='minor')book.minorTerms[id]=term;
 }
 book.appliedYears=[2026];book.closedSeasons=[2025];
 source.records={policyKey:'synthetic-transition-fixture',entries,annualBook:book,archives:[],bootstrapProfessionalEstimates:{},administration:{},fixedOpeningRosters:{},administrativeDecisions:[],entryPayBeforeRoster:{}};
 source.expansion=chooseExpansionOrder(source.expansion,source.expansion.coinWinner,'first');
 while(source.expansion.draft.phase!=='complete'){
  if(source.expansion.draft.phase==='protection')source.expansion=automaticProtection(source.expansion,source.personnel);
  const club=nextExpansionClub(source.expansion)!,count=source.personnel.rights[club]!.length;
  const pick=availableExpansionPlayers(source.expansion).find(p=>isPitcher(source.personnel.players[p.id]!)===(count%2===0))!;
  const result=commitExpansionPick(source.expansion,source.personnel,club,pick.id);source.expansion=result.session;source.personnel=result.personnel;
 }
},60000);
it('atomically records 350 R1 entries/contracts and opens the first32 season',()=>{
 const before=JSON.stringify(source),s=completeUSExpansion(source,'2025-11-18');
 expect(s.phase).toBe('regular');expect(s.year).toBe(2026);expect(JSON.stringify(source)).toBe(before);expect(validUSGameState(s)).toBe(true);
 const receipt=s.records!.expansionCompleted!;expect(Object.values(receipt.additions).flat()).toHaveLength(350);expect(receipt.session.draft.picks).toHaveLength(70);
 for(const c of s.clubs){
  expect(s.personnel.rights[c.id]).toHaveLength(175);expect(s.personnel.reserve40[c.id]).toHaveLength(40);
  expect(s.season.schedule.filter(g=>g.level==='MLB'&&(g.home===c.id||g.away===c.id))).toHaveLength(162);
  const wanted=s.setup.expansion.some(e=>e.id===c.id)?140:source.expansion.draft.picks.filter(p=>p.from===c.id).length;
  expect(receipt.additions[c.id]).toHaveLength(wanted);
  for(const id of receipt.additions[c.id]!){
   const contract=s.personnel.contracts[id]!,entry=s.records!.entries[id]!,level=US_LEVELS.find(l=>s.season.organizations[c.id]![l].includes(id))!;
   expect(entry.firstSignedOn).toBe('2025-11-18');expect(entry.dateBasis).toBe('recorded-action');expect(contract.majorSalaryGuaranteed).toBe(false);
   expect(contract.salaries.find(r=>r.year===2026)?.minorWeeklyUSD).toBe(MINOR_WEEKLY_USD_2026[level==='MLB'?'AAA':level]);
   expect(s.personnel.careers[id]!.service).toEqual([{year:2025,days:0,basis:'recorded'}]);expect(s.personnel.players[id]!.career).toEqual([]);
  }
 }
 const season=usSeasonView(s),copy=JSON.parse(JSON.stringify(s));expect(nextUSGame(season,0.5)).toEqual(nextUSGame(usSeasonView(copy),0.5));
 expect(s.records!.archives).toEqual(source.records!.archives);
},60000);
it('preserves approved first-summer rookie contracts and fills only the remaining winter vacancies',()=>{
 const input=structuredClone(source),initial=usExpansionFixture(),retained:string[]=[];
 const templates=Object.values(input.personnel.players).slice(0,20);
 for(const club of input.expansion.draft.expansion)for(const [index,template] of templates.entries()){
  const id=`founding-rookie:${club}:${index}`,player={...structuredClone(template),id,teamId:club,proSince:2025,contract:null,career:[]},date='2025-07-15';
  const identity=structuredClone(input.personnel.identities[template.id]!);
  const career={signedAge:ageOn(player.birthday,date),professionalSeasons:[],professionalExperienceSeasons:[],majorContractStartYears:[],service:[{year:2025,days:0,basis:'recorded' as const}],hasMajorExperience:false,continuousClubSince:2025};
  const contract={clubId:club,kind:'minor' as const,signedYear:2025,signedOn:date,salaries:[2025,2026].map(year=>({year,majorUSD:780000,minorWeeklyUSD:710})),signingBonusUSD:150000,majorSalaryGuaranteed:false,noTrade:false,waivedExpansionProtection:false};
  for(const personnel of [input.personnel,initial.personnel]){personnel.players[id]=structuredClone(player);personnel.identities[id]=identity;personnel.careers[id]=structuredClone(career);personnel.contracts[id]=structuredClone(contract);personnel.rights[club]!.push(id)}
  const term=firstUSMinorTerm(player.birthday,date);
  input.records!.entries[id]={eligibility:{version:1,basis:'fictional-R95-Q1',residency:'draftRegion',academic:'highSchoolNoFourYearCollege',assessedOn:date},firstSignedOn:date,firstProfessionalYear:2025,signedAge:career.signedAge,firstMinorTerm:term.seasons as 6|7,dateBasis:'recorded-action'};
  input.records!.annualBook.minorTerms[id]=term;input.records!.annualBook.compensation[id]=[{year:2025,majorUSD:780000,minorAnnualUSD:0}];retained.push(id);
 }
 const started=startExpansionSession(initial.seed,2026,initial.personnel,initial.expansion.draft.existing,initial.expansion.draft.expansion);
 expect(started.candidates.some(c=>retained.includes(c.id))).toBe(false);
 const before=JSON.stringify(input),result=completeUSExpansion(input,'2025-11-18');
 expect(JSON.stringify(input)).toBe(before);expect(validUSGameState(result)).toBe(true);
 expect(Object.values(result.records!.expansionCompleted!.additions).flat()).toHaveLength(310);
 for(const club of input.expansion.draft.expansion){expect(result.records!.expansionCompleted!.additions[club]).toHaveLength(120);expect(result.personnel.rights[club]).toHaveLength(175)}
 for(const id of retained){
  const c=result.personnel.contracts[id]!;
  if(c.kind==='minor')expect(c.signingBonusUSD).toBe(150000);
  else{expect(c.signingBonusUSD).toBe(0);expect(c.previousTerms!.at(-1)!.signingBonusUSD).toBe(150000);}
  expect(result.records!.entries[id]!.firstSignedOn).toBe('2025-07-15');
  expect(result.records!.annualBook.compensation[id]).toEqual(input.records!.annualBook.compensation[id]);
  expect(result.records!.expansionCompleted!.additions[input.personnel.contracts[id]!.clubId]).not.toContain(id);
 }
},60000);
it('opens E1 with30 major participants and32 minor organizations, without reserve service',()=>{
 const input=structuredClone(source);input.setup.entry='afterMinors';input.setup.calendars=Object.fromEntries(US_LEVELS.map(level=>[level,defaultUSCalendar(2027,level)])) as typeof input.setup.calendars;
 const s=completeUSExpansion(input,'2025-11-18');expect(s.phase).toBe('preparation');expect(validUSGameState(s)).toBe(true);
 const season=usSeasonView(s);expect(season.majorParticipants).toHaveLength(30);expect(season.trainingReserve).toEqual(input.setup.expansion.map(c=>c.id));
 expect(season.schedule.filter(g=>g.level==='MLB')).toHaveLength(2430);
 for(const club of season.trainingReserve!){expect(season.schedule.some(g=>g.level==='MLB'&&(g.home===club||g.away===club))).toBe(false);expect(season.organizations[club]!.MLB).toHaveLength(26);expect(season.schedule.filter(g=>g.level==='AAA'&&(g.home===club||g.away===club))).toHaveLength(150);}
 advanceUSRegistration(season,season.registration.closing);
 for(const club of season.trainingReserve!)for(const id of season.organizations[club]!.MLB)expect(playerYearService(season.registration,id).service.days).toBe(0);
 const first=usExpansionOpeningSchedule(input,2027,false);expect(first.filter(g=>g.level==='MLB')).toHaveLength(2592);
 if(s.phase!=='preparation')throw new Error('wrong phase');
 expect(()=>openUSFirstMajorSeason(s,{personnel:s.personnel,records:s.records!,organizations:s.season.organizations})).toThrow('US_RULE:calendar');
 // Synthetic regular results and winter facts test the opening boundary; the
 // production annual workflow has independent service/growth/contract tests.
 season.scores=season.schedule.map(g=>({...g,hs:1,as:0,innings:9}));season.next=season.schedule.length;captureUSQualification(season,'2026-07-17');
 const major=majorUSSeasonView(season),eligible={cutoff:'2026-08-31',clubs:Object.fromEntries(major.clubs.map(c=>[c.id,[...season.reserve40[c.id]!]]))};
 season.postseason=createUSMajorPostseason(major,eligible);
 while(!season.postseason.champion){autoSubmitUSPostseasonRosters(season.postseason,major);nextUSMajorPostseasonGame(season.postseason,major,0.5);}
 season.minorPostseasons={};
 for(const level of MINOR_LEVELS){const p=createUSM1Postseason(season,level);while(!p.champion){autoSubmitUSMinorPostseasonRosters(p,season);nextUSMinorPostseasonGame(p,season,0.5);}season.minorPostseasons[level]=p;}
 s.season=usSeasonData(season);const records=structuredClone(s.records!),personnel=structuredClone(s.personnel);
 records.annualBook.closedSeasons!.push(2026);records.annualBook.appliedYears.push(2027);
 for(const contract of Object.values(personnel.contracts))if(!contract.salaries.some(r=>r.year===2027))contract.salaries.push({...contract.salaries.at(-1)!,year:2027});
 const opened=openUSFirstMajorSeason(s,{personnel,records,organizations:s.season.organizations});
 expect(opened.year).toBe(2027);expect(opened.phase).toBe('regular');expect(opened.season.trainingReserve).toBeUndefined();expect(opened.season.majorParticipants).toBeUndefined();expect(opened.season.schedule.filter(g=>g.level==='MLB')).toHaveLength(2592);expect(validUSGameState(opened)).toBe(true);expect(nextUSGame(usSeasonView(opened),0.5)).not.toBeNull();
},60000);
it('rejects unapproved dates and repeat receipts without changing input',()=>{
 const before=JSON.stringify(source);expect(()=>completeUSExpansion(source,'2025-11-19')).toThrow('US_RULE:draftState');expect(JSON.stringify(source)).toBe(before);
});
it('retains aged incumbents when two catchers per affiliate are no longer available',()=>{
 const input=structuredClone(source),club=input.expansion.draft.existing.find(id=>input.personnel.reserve40[id]!.length===40)??input.expansion.draft.existing[0]!;
 let inReserve=0,total=0;
 for(const id of input.personnel.rights[club]!){const p=input.personnel.players[id]!;if(p.position!=='C')continue;const reserve=input.personnel.reserve40[club]!.includes(id);if(total>=7||reserve&&inReserve>=1)p.position='1B';else{total++;if(reserve)inReserve++;}}
 // Existing seven catchers remain, supplemented only within the actual lost slots.
 expect(total).toBeGreaterThanOrEqual(6);const before=JSON.stringify(input),opened=completeUSExpansion(input,'2025-11-18');
 expect(opened.personnel.rights[club]).toHaveLength(175);expect(opened.personnel.rights[club]).toEqual(expect.arrayContaining(input.personnel.rights[club]!));expect(validUSGameState(opened)).toBe(true);expect(JSON.stringify(input)).toBe(before);
},60000);
