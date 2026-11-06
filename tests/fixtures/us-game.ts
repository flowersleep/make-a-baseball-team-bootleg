/** Synthetic identities, salaries and careers for integration tests only. Not a production initializer. */
import {createUSClubNames} from '../../src/leagues/us/names';
import {US_LEVELS,developmentClass,selectOrganizationAdditions,assignOrganization} from '../../src/leagues/us/player-supply';
import {defaultUSCalendar} from '../../src/leagues/us/calendar';
import type {USGameState} from '../../src/leagues/us/state';
import {usSeasonData} from '../../src/leagues/us/state';
import {createUSSeason} from '../../src/leagues/us/season';
import {createUSIdentity,applyUSIdentity} from '../../src/leagues/us/identity';
import type {USPersonnel} from '../../src/leagues/us/personnel';
import {startExpansionSession} from '../../src/leagues/us/expansion-session';
import {majorSchedule} from '../../src/leagues/us/schedule';
import {dateSchedule} from '../../src/leagues/us/calendar';
export function usSetupFixture():Extract<USGameState,{phase:'setup'}>{
 const seed='save-schema-fixture',year=2025;
 const expansion:[{id:string;league:'A';division:'east';city:{ko:string;en:string;ja:string}},{id:string;league:'B';division:'west';city:{ko:string;en:string;ja:string}}]=[{id:'us:user',league:'A',division:'east',city:{ko:'검증 지역 A',en:'Audit A',ja:'検証地域A'}},{id:'us:cpu',league:'B',division:'west',city:{ko:'검증 지역 B',en:'Audit B',ja:'検証地域B'}}];
 return {mode:'us',schema:1,seed,year,phase:'setup',userClub:'us:user',clubs:createUSClubNames(seed,expansion),setup:{foundingYear:year,scenario:'sandbox',profile:'standard',entry:'immediate',expansion,calendars:Object.fromEntries(US_LEVELS.map(l=>[l,defaultUSCalendar(year+1,l)])) as never}};
}
export function usPersonnelFixture(base=usSetupFixture(),expansionOnly=false){
 const source=selectOrganizationAdditions([],developmentClass(base.seed,2020,0));
 const p:USPersonnel={players:{},identities:{},careers:{},contracts:{},rights:{},reserve40:{}};
 const organizations:ReturnType<typeof createUSSeason>['organizations']={};
 for(const c of base.clubs){
  p.rights[c.id]=[];p.reserve40[c.id]=[];
  if(expansionOnly&&base.setup.expansion.some(x=>x.id===c.id))continue;
  const owned=source.map(s=>{const x=structuredClone(s);x.id=c.id+':'+x.id;const identity=createUSIdentity(base.seed,x.id);applyUSIdentity(x,identity);x.teamId=c.id;x.status='active';x.contract=null;p.identities[x.id]=identity;p.players[x.id]=x;p.rights[c.id]!.push(x.id);return x});
  const org=assignOrganization(owned);organizations[c.id]=org;p.reserve40[c.id]=[...org.MLB,...org.AAA.slice(0,14)];
  for(const x of owned){p.careers[x.id]={signedAge:20,professionalSeasons:[2020,2021,2022,2023,2024,2025],professionalExperienceSeasons:[2025],majorContractStartYears:[2025],service:[{year:2025,days:172,basis:'recorded'}],hasMajorExperience:true,continuousClubSince:2020};p.contracts[x.id]={clubId:c.id,kind:p.reserve40[c.id]!.includes(x.id)?'major':'minor',signedYear:2025,salaries:[{year:2026,majorUSD:780000,minorWeeklyUSD:850,minorAnnualUSD:127100}],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false};}
 }
 return {personnel:p,organizations};
}
export function usExpansionFixture():Extract<USGameState,{phase:'expansion'}>{const base=usSetupFixture(),{personnel}=usPersonnelFixture(base,true),year=2026;return {...base,year,phase:'expansion',personnel,expansion:startExpansionSession(base.seed,year,personnel,base.clubs.slice(0,30).map(c=>c.id),['us:user','us:cpu'])};}
export function usRegularFixture():Extract<USGameState,{phase:'regular'}>{
 const base=usSetupFixture(),{personnel,organizations}=usPersonnelFixture(base),year=2026;
 const season=createUSSeason({seed:base.seed,year,clubs:base.clubs,players:personnel.players,reserve40:personnel.reserve40,twoWayQualified:[],organizations,schedule:[{id:'saved-game-1',round:0,home:'us:user',away:'us:cpu',date:'2026-03-26',level:'MLB'},{id:'saved-game-2',round:1,home:'us:cpu',away:'us:user',date:'2026-03-27',level:'MLB'}]});
 return {...base,year,phase:'regular',personnel,season:usSeasonData(season)};
}
/** Deliberately scripted 81-81 records for qualification/save UI tests, not simulated season evidence. */
export function usQualificationFixture():Extract<USGameState,{phase:'regular'}>{
 const s=usRegularFixture(),schedule=dateSchedule(majorSchedule(s.clubs,0),defaultUSCalendar(s.year,'MLB')).map(g=>({...g,level:'MLB' as const}));
 const season=createUSSeason({seed:s.seed,year:s.year,clubs:s.clubs,players:s.personnel.players,reserve40:s.personnel.reserve40,twoWayQualified:[],organizations:s.season.organizations,schedule});
 season.scores=season.schedule.map(g=>({...g,hs:1,as:0,innings:9}));season.next=season.schedule.length;
 return {...s,season:usSeasonData(season)};
}
