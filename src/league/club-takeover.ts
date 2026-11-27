import {validPolicies} from './club-policy-effects';
import {shownChampion,shownTable} from './real-history';
import {validMuseum} from './club-museum';
import {validClubEvents} from './club-events';
import {validReel} from './club-reel';
import {validDeadline} from './club-deadline';
import {k} from '../i18n';
import {clubContentEnabled} from '../content/flags';
import {leagueScenario} from '../content/scenarios/catalog';
import {takeoverPackage,type ClubSnapshot} from '../content/scenarios/rules';
import {validCampus} from '../content/campus/validate';
import {candidateCities,CITIES,SCENARIO_CITIES,REAL_CLUB_CITIES} from '../club/cities';
import {PARENT_COMPANY_TYPES} from '../club/types';
import {leagueProfile} from '../rules/profile';
import {clubState,initialClubState} from './fans';
import {budgetFor} from './expansion-budget';
import {baseSupport} from './parent';
import {salaryIn} from './contracts';
import {orgPlayers,type LeagueState,type UserClub,type FacilityKind} from './state';
import {profileCashToNative} from './profile-cash-book';
import {syncCampus} from './club-campus';
import {validEquipment} from './club-equipment';
import {validInvestments,validInvestmentSettlements} from './club-investments';
import {validClubInsurance} from './club-insurance';
import {validClubCity} from './club-city';
import {DIFFICULTY} from './tuning';

type Personal='leagueScenario'|'industry'|'industryActivity'|'jobOffers'|'managementSince'|'scenario'|'timeline'|'achievements'|'log'|'tutorialSeen'|'tutorialOff'|'entry'|'former';
export interface ManagedClubArchive {leftIn:number;operations:Omit<UserClub,Personal>}
const personal:Personal[]=['leagueScenario','industry','industryActivity','jobOffers','managementSince','scenario','timeline','achievements','log','tutorialSeen','tutorialOff','entry','former'];
/** Archive belongs to the club. AI operation continues through the original path, without a second campus simulation. */
export function archiveManagedClub(s:LeagueState,year=s.year):void{
 if(!clubContentEnabled()||!s.user)return;
 const operations=structuredClone(s.user);for(const key of personal)delete operations[key];
 if(operations.investmentInsurance){const b=operations.investmentInsurance;for(const claim of b.injuries)claim.closedOn??=claim.observedThrough;}
 s.managedClubs={...s.managedClubs,[s.user.teamId]:{leftIn:year,operations:structuredClone(operations)}};
}
export function takeoverSnapshots(s:LeagueState,year=s.year):ClubSnapshot[]{
 const last=s.history.filter(h=>h.year<=year).at(-1);
 return s.teams.filter(t=>t.firstTeamFrom!==null&&t.firstTeamFrom<=year&&s.rosters[t.id]).map(t=>{
  const club=s.clubs?.[t.id]??initialClubState(s,t.id),row=last&&shownTable(last).find(r=>r.teamId===t.id);
  return {id:t.id,city:t.region,rank:row?.rank??s.teams.length,champion:!!last&&shownChampion(last)===t.id,
   market:leagueProfile().clubData.attendance.popularity[t.id]??club.popularity,
   payroll:orgPlayers(s,t.id).reduce((n,p)=>n+salaryIn(p,year),0),lastTitle:s.history.filter(h=>h.year<=year&&shownChampion(h)===t.id).at(-1)?.year??null};
 });
}
function cityIdFor(s:LeagueState,id:string):string{
 const saved=s.managedClubs?.[id]?.operations.settings.cityId;if(saved)return saved;
 if(s.twelve?.teamId===id)return s.twelve.cityId;
 const team=s.teams.find(t=>t.id===id)!;
 // Existing foreign clubs already have coordinates keyed by club id. Do not invent a candidate city/population.
 if(leagueProfile().travel?.clubLocations[id])return `club:${id}`;
 const name=team.region.split('·')[0];
 return [...CITIES,...SCENARIO_CITIES,...REAL_CLUB_CITIES].find(c=>c.name===name)?.id??`club:${id}`;
}
/** Existing-club appointment: no founding, new players, entry fee, distribution picks, or second cash grant. */
export function takeOverExistingClub(s:LeagueState,id:string,year=s.year):void{
 if(!clubContentEnabled()||!s.user||id===s.user.teamId)return;
 const old=s.user,team=s.teams.find(t=>t.id===id),from=s.teams.find(t=>t.id===old.teamId);
 if(!team||!from||team.firstTeamFrom===null||team.firstTeamFrom>year||!s.rosters[id])throw Error(k('port.content.jobs.unavailable'));
 const clubs=takeoverSnapshots(s,year),snapshot=clubs.find(c=>c.id===id)!;
 const pkg=takeoverPackage(leagueScenario('takeoverFree')!,snapshot,clubs),saved=s.managedClubs?.[id]?.operations;
 const own=team.parent?.type&&PARENT_COMPANY_TYPES[team.parent.type]?team.parent.type:clubState(s,id).sponsor?'namingRights':'midsize';
 const parentName=team.parent?.name||clubState(s,id).sponsor?.name||team.name;
 const settings={...(saved?.settings??old.settings),name:team.name,short:team.short,color:team.color,cityId:cityIdFor(s,id),
  parentType:own,parentName,stadium:'existing' as const,promotion:'immediate' as const,scenario:null,
  difficulty:old.settings.difficulty,stops:old.settings.stops,offerStop:old.settings.offerStop,combineStop:old.settings.combineStop,
  firing:old.settings.firing,tutorial:old.settings.tutorial,autoPrep:old.settings.autoPrep,board:old.settings.board,
  financePlan:saved?.settings.financePlan??'standard' as const};
 delete settings.twelve;delete settings.profileAssignment;delete settings.leagueScenario;delete settings.takeoverClub;delete settings.start;
 const cash=s.profileCash?.cash.clubs[id];
 if(s.profileCash&&!cash)throw Error(k('port.content.jobs.unavailable'));
 // fund does not use the city's market; a known template lets the existing budget function supply it unchanged.
 const initial=()=>budgetFor({...settings,cityId:candidateCities()[0]!.id,difficulty:'normal'}).fund;
 const fund=cash?profileCashToNative(cash.balanceCents):saved?.fund??initial();
 const source=cash?'actual':saved?'archive':'initial';
 const next:UserClub={...(saved?structuredClone(saved):{}),teamId:id,settings,fund,
  payrollBudget:saved?.payrollBudget??Math.round(snapshot.payroll*pkg.payroll.times),takeoverPayrollBase:saved?.takeoverPayrollBase??Math.round(snapshot.payroll*pkg.payroll.times),firstTeamYear:team.firstTeamFrom,
  support:saved?.support??Math.round(baseSupport(own,settings.financePlan)*DIFFICULTY.money[settings.difficulty]*pkg.support),
  trust:pkg.trust,budgetScale:saved?.budgetScale??1,ledger:saved?.ledger?structuredClone(saved.ledger):[],
  facilities:saved?saved.facilities:pkg.facilities as Partial<Record<FacilityKind,number>>,managementSince:year,
  ...(old.scenario?{scenario:old.scenario}:{}),timeline:(old.timeline??[]).map(({year,text})=>({year,text})),
  ...(old.achievements?{achievements:old.achievements}:{}),...(old.log?{log:old.log}:{}),
  ...(old.tutorialSeen?{tutorialSeen:old.tutorialSeen}:{}),...(old.tutorialOff?{tutorialOff:old.tutorialOff}:{}),
  ...(old.entry?{entry:old.entry}:{}),industry:old.industry??50,...(old.industryActivity?{industryActivity:old.industryActivity}:{}),
  former:[...(old.former??[]),{teamId:old.teamId,name:from.name,from:old.managementSince??old.firstTeamYear,to:year-1}]};
 delete next.fired;delete next.goals;if(next.independent)delete next.trust;
 archiveManagedClub(s,year-1);
 s.user=next;
 if(next.investments?.some(row=>row.id==='injuryCover')){const b=next.investmentInsurance??={injuries:[],damage:[]};b.acceptFrom=s.profileCalendar?.date??`${year}-01-01`;b.through=b.acceptFrom;}
 syncCampus(s);
 if(!saved){next.ledger.push({year,label:k(`port.content.jobs.cash.${source}`),amount:source==='initial'?fund:0,capital:true});next.settledAt=next.ledger.length;}
 const text=k('port.content.jobs.joined',{club:team.name,year});
 (next.log??=[]).push({year,text});(next.timeline??=[]).push({year,text});
}
export function validManagedClubs(value:unknown,teams:readonly {id:string}[]):boolean{
 if(value===undefined)return true;
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>teams.length)return false;
 return Object.entries(value).every(([id,raw])=>{
  const a=raw as ManagedClubArchive,u=a?.operations;
  return teams.some(t=>t.id===id)&&!!a&&Number.isInteger(a.leftIn)&&a.leftIn>=1800&&a.leftIn<=9999&&!!u&&u.teamId===id&&
   Number.isFinite(u.fund)&&Number.isFinite(u.payrollBudget)&&u.payrollBudget>=0&&Number.isInteger(u.firstTeamYear)&&!!u.settings&&typeof u.settings.cityId==='string'&&!!PARENT_COMPANY_TYPES[u.settings.parentType]&&Array.isArray(u.ledger)&&
   validCampus(u.campus)&&validEquipment(u.equipment)&&validInvestments(u.investments)&&validInvestmentSettlements(u.investmentSettlements)&&validClubInsurance(u.investmentInsurance)&&validClubCity(u.city)&&validPolicies(u.policies)&&validMuseum(u.museum)&&validClubEvents(u.clubEvents)&&validReel(u.reel)&&validReel(u.reelWork)&&validDeadline(u.deadline)&&(u.policySwapYear===undefined||Number.isInteger(u.policySwapYear));
 });
}
