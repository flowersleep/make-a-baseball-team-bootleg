import {SIM_VERSION} from '../../core/version';
import {validateUSWaiverCalendar} from './waiver-calendar';
import {US_RULES,US_FINANCE_PROFILES} from './rules';
import {validateClubs,majorSchedule} from './schedule';
import {validatePersonnel} from './personnel';
import {createUSSeason,majorUSSeasonView} from './season';
import {US_LEVELS} from './player-supply';
import {validISODate,addCalendarDays} from './calendar';
import {US_SCENARIOS,usSeasonView,type USGameState} from './state';
import {expansionOrder} from './expansion-session';
import {automaticExemption,mandatoryProtection} from './expansion';
import {calculateUSQualification} from './qualification';
import {checkUSMajorPostseason} from './postseason-flow';
import {assertUSHistoryCheckpoint} from './historical-initializer';
import {validateUSAnnualContractBook} from './annual-contracts';
import {checkUSM1Postseason} from './minor-postseason';
import {MINOR_LEVELS} from './types';
import {checkUSHistoricalMinorPostseason} from './historical-minor-postseason';
import {validUSOffseasonState} from './offseason-check';
import {assertUSLiveSeasonAdministration} from './live-season-administration';
import {validateUSPayrollLedger} from './payroll-ledger';
import {validateUSCompletedFinancialPayroll} from './completed-payroll';
import {validateUSRosterTransactionBook} from './roster-transactions';
import {validateUSRecruitmentCalendar} from './recruitment-calendar';
import {validateUSHistoricalBudgetBook} from './history-budget-runtime';
import {validateUSPPIBook} from './prospect-career';
import {validateUSProspectRanking} from './prospect-ranking';
import {validateUSHistoricalLotteries} from './historical-lottery';
import {validateUSInternationalAllocations} from './international-pools';
import {createUSFoundingTraining} from './founding-training';
import {validateUSRule5Session} from './rule5-session';
import {validateUSQOSession} from './qualifying-offers';
import {usSavedQOSignings} from './live-recruitment-year';
import {validateUSLiveDraftPoolState} from './live-draft-pool';
import {validateUSCompletedWinters} from './completed-winter-check';
import {validateUSSavedRule5Returns} from './rule5-restrictions';
import {validateUSPlayingMarket} from './playing-market-check';
import {validateUSCompletedPlayingMarkets} from './completed-playing-market';
import {usScenarioProgress} from './scenario-goals';

export const US_SAVE_FORMAT='baseball-team-us-save';
export const US_SAVE_SIM=`${US_RULES.version}+source-${SIM_VERSION}`;
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const integer=(n:unknown)=>Number.isSafeInteger(n);
const label=(s:unknown)=>typeof s==='string'&&s.trim().length>0&&s.length<=80&&!/[\u0000-\u001f\u007f]/.test(s);
const names=(v:unknown)=>object(v)&&['ko','en','ja'].every(l=>label(v[l]));
const finiteTree=(x:unknown):boolean=>typeof x==='number'?Number.isFinite(x):Array.isArray(x)?x.every(finiteTree):object(x)?Object.values(x).every(finiteTree):true;

/** Validate before any save can enter the simulation. This never repairs or applies KBO migration rules. */
export function validUSGameState(raw:unknown,onError?:(error:unknown)=>void):raw is USGameState {
 try{
  if(!object(raw)||raw.mode!=='us'||raw.schema!==1||typeof raw.seed!=='string'||!raw.seed||!integer(raw.year)||!['setup','history','foundingSeason','preparation','expansion','regular','offseason'].includes(String(raw.phase)))return false;
  const s=raw as unknown as USGameState;
  validateClubs(s.clubs);
  if(s.clubs.some(c=>!names(c.names)||!names(c.city))||!s.clubs.some(c=>c.id===s.userClub))return false;
  const setup=s.setup;
  if(setup?.openingRosterLeadDays!==undefined&&![15,33].includes(setup.openingRosterLeadDays))return false;
  if(setup?.waiverCalendar)validateUSWaiverCalendar(setup.waiverCalendar);
  if(!setup||!integer(setup.foundingYear)||setup.foundingYear<1900||setup.foundingYear>9997||!US_SCENARIOS.includes(setup.scenario)||!Object.hasOwn(US_FINANCE_PROFILES,setup.profile)||!['immediate','afterMinors'].includes(setup.entry))return false;
  if(s.year<setup.foundingYear||s.year>9999)return false;
  usScenarioProgress(s);
  if(s.date!==undefined&&(!validISODate(s.date)||Number(s.date.slice(0,4))<s.year||Number(s.date.slice(0,4))>s.year+1))return false;
  if(s.recruitment)validateUSRecruitmentCalendar(s.recruitment);
  if(!Array.isArray(setup.expansion)||setup.expansion.length!==2||setup.expansion[0].id!==s.userClub||setup.expansion.some(c=>!s.clubs.some(t=>t.id===c.id&&t.league===c.league&&t.division===c.division)||!names(c.city)))return false;
  const entryYear=setup.foundingYear+(setup.entry==='immediate'?1:2);
  for(const level of US_LEVELS){
   const p=setup.calendars[level];
   if(!p||!validISODate(p.opening)||!validISODate(p.closing)||p.opening>p.closing||Number(p.opening.slice(0,4))!==entryYear||Number(p.closing.slice(0,4))!==entryYear||!Array.isArray(p.excluded)||new Set(p.excluded).size!==p.excluded.length||p.excluded.some(d=>!validISODate(d)||d<p.opening||d>p.closing))return false;
   const available=Math.round((Date.parse(p.closing)-Date.parse(p.opening))/86400000)+1-p.excluded.length;
   // S1 has 168 league-wide rounds: individual clubs play 162 and have staggered byes.
   if(available<(level==='MLB'?majorSchedule(s.clubs,0).length:US_RULES.minorGames[level]))return false;
  }
  if(s.phase==='setup')return s.year===setup.foundingYear&&!('personnel' in s)&&!('season' in s)&&!('expansion' in s);
  if(s.phase==='history'){
   assertUSHistoryCheckpoint(s.history);
   const original=s.clubs.filter(c=>!setup.expansion.some(e=>e.id===c.id));
   return s.year===setup.foundingYear&&s.history.seed===s.seed&&s.history.foundingYear===s.year&&JSON.stringify(s.history.clubs.map(c=>[c.id,c.league,c.division]))===JSON.stringify(original.map(c=>[c.id,c.league,c.division]));
  }
  if(s.records){
   for(const a of s.records.completedSeasons??[])validateUSCompletedFinancialPayroll(a);
   if(s.records.liveWinters)validateUSCompletedWinters(s.records.liveWinters,s.clubs.map(c=>c.id),new Set(Object.keys(s.personnel.players)),s.year,s.date??`${s.year}-01-01`);
   if(s.records.playingMarkets)validateUSCompletedPlayingMarkets(s.records.playingMarkets,s.seed,s.date??`${s.year}-01-01`);
   if(s.records.rule5History){if(new Set(s.records.rule5History.map(r=>r.year)).size!==s.records.rule5History.length)return false;for(const r of s.records.rule5History){validateUSRule5Session(r);if(r.stage!=='complete'||r.year>s.year)return false;}}
   if(s.records.budget)validateUSHistoricalBudgetBook(s.records.budget);
   if(s.records.prospects)validateUSPPIBook(s.records.prospects);
   if(s.records.historicalLottery)validateUSHistoricalLotteries(s.records.historicalLottery);
   if(s.records.winterQO){if(new Set(s.records.winterQO.map(q=>q.completedYear)).size!==s.records.winterQO.length)return false;for(const q of s.records.winterQO){validateUSQOSession(q);if(q.completedYear>s.year||q.seed!==s.seed)return false;}}
   if(s.records.internationalAllocations){if(!s.records.budget)return false;validateUSInternationalAllocations(s.records.internationalAllocations,usSavedQOSignings(s));}
   validateUSAnnualContractBook(s.records.annualBook);
   if(!s.records.policyKey||!object(s.records.entries)||!Array.isArray(s.records.archives)||!object(s.records.bootstrapProfessionalEstimates))return false;
   for(const [id,e] of Object.entries(s.records.entries))if(!s.personnel.players[id]||!validISODate(e.firstSignedOn)||e.firstProfessionalYear!==s.personnel.players[id]!.proSince||e.eligibility.assessedOn!==e.firstSignedOn)return false;
  }
  validateUSLiveDraftPoolState(s);
  validateUSSavedRule5Returns(s);
  validatePersonnel(s.personnel);
  const clubIds=new Set(s.clubs.map(c=>c.id));
  if(Object.keys(s.personnel.rights).length!==32||Object.keys(s.personnel.rights).some(id=>!clubIds.has(id)))return false;
  for(const [id,p] of Object.entries(s.personnel.players)){
   if(p.id!==id||!validISODate(p.birthday)||!object(p.hidden?.current)||!object(p.hidden?.potential)||!object(p.scouting?.tools)||!object(p.scouting?.futureTools)||!finiteTree(p)||!Array.isArray(p.career)||!names(s.personnel.identities[id]?.names)||!names(s.personnel.identities[id]?.countryNames))return false;
  }
  if(s.phase==='offseason')return validUSOffseasonState(s,onError);
  if(s.phase==='expansion'){
   const e=s.expansion,d=e.draft;
   if(e.seed!==s.seed||e.year!==s.year+(s.winterContext?1:0)||!['protection','picking','complete'].includes(d.phase)||![0,1,2].includes(d.round)||d.existing.length!==30||d.expansion.length!==2||new Set([...d.existing,...d.expansion]).size!==32||[...d.existing,...d.expansion].some(id=>!clubIds.has(id))||!d.expansion.includes(s.userClub)||!d.expansion.includes(e.coinWinner)||!Array.isArray(e.candidates)||new Set(e.candidates.map(c=>c.id)).size!==e.candidates.length||!Array.isArray(d.picks)||new Set(d.picks.map(p=>p.playerId)).size!==d.picks.length)return false;
   if(s.winterContext&&(!s.winter||s.date!==`${s.year}-11-18`||!s.records||!validUSOffseasonState({...s,...s.winterContext,phase:'offseason',records:s.records,date:s.date})))return false;
   if(e.orderChoice!==null&&!['first','secondAndThird'].includes(e.orderChoice))return false;
   if(!e.orderChoice&&(d.picks.length||d.phase!=='protection'||d.round!==0))return false;
   if(new Set(d.submitted).size!==d.submitted.length||d.submitted.some(id=>!d.existing.includes(id))||(d.phase==='picking'&&d.submitted.length!==30))return false;
   for(const [club,ids] of Object.entries(d.protection))if(!d.existing.includes(club)||ids.length>US_RULES.expansion.protection[d.round]||new Set(ids).size!==ids.length||ids.some(id=>!e.candidates.some(c=>c.id===id&&c.clubId===club)))return false;
   for(const round of [0,1,2] as const){
    const picks=d.picks.filter(p=>p.round===round),limit=US_RULES.expansion.perClub[round]*2;
    if(picks.length>limit||round>d.round&&picks.length||round<d.round&&picks.length!==limit||new Set(picks.map(p=>p.from)).size!==picks.length)return false;
    if(e.orderChoice){const order=expansionOrder(e,round);if(picks.some((p,i)=>p.clubId!==order[i]))return false;}
   }
   if(d.picks.some((p,i)=>![0,1,2].includes(p.round)||i>0&&p.round<d.picks[i-1]!.round))return false;
   for(const pick of d.picks){const c=e.candidates.find(c=>c.id===pick.playerId);if(!c||c.clubId!==pick.from||c.freeAgent||automaticExemption(c)||mandatoryProtection(c)||!s.personnel.rights[pick.clubId]?.includes(pick.playerId)||!s.personnel.reserve40[pick.clubId]?.includes(pick.playerId))return false;}
   return d.phase==='complete'?d.picks.length===70:d.picks.length<70;
  }
  if(s.phase==='foundingSeason'&&s.year!==setup.foundingYear||s.phase==='preparation'&&(setup.entry!=='afterMinors'||s.year!==setup.foundingYear+1))return false;
  const season=usSeasonView(s),fresh=createUSSeason(season);
  if(season.foundingTraining){
   const f=season.foundingTraining,expected=createUSFoundingTraining(setup);
   if(s.phase!=='foundingSeason'||f.policy!=='F-camp'||f.year!==s.year||JSON.stringify(f.calendars)!==JSON.stringify(expected.calendars)||Object.keys(f.rosters).length!==2)return false;
   for(const c of setup.expansion){const ids=f.rosters[c.id];if(!Array.isArray(ids)||ids.length>175||new Set(ids).size!==ids.length||ids.length!==s.personnel.rights[c.id]!.length||ids.some(id=>!s.personnel.rights[c.id]!.includes(id)||s.personnel.contracts[id]?.kind!=='minor'||s.personnel.reserve40[c.id]!.includes(id)))return false;}
  }
  if(s.season.participatingClubs&&(new Set(s.season.participatingClubs).size!==s.season.participatingClubs.length||s.season.participatingClubs.some(id=>!clubIds.has(id))))return false;
  if(s.phase==='foundingSeason'&&(season.clubs.length!==30||setup.expansion.some(c=>season.clubs.some(t=>t.id===c.id))))return false;
  if(s.phase==='preparation'&&(!season.majorParticipants||season.majorParticipants.length!==30||season.trainingReserve?.length!==2||setup.expansion.some(c=>!season.trainingReserve!.includes(c.id)||season.majorParticipants!.includes(c.id))))return false;
  if(s.phase==='regular'&&(season.trainingReserve?.length||season.majorParticipants&&season.majorParticipants.length!==32))return false;
  if(!integer(season.next)||season.next<0||season.next>season.schedule.length||season.scores.length!==season.next||JSON.stringify(fresh.schedule)!==JSON.stringify(season.schedule))return false;
  for(const [i,score] of season.scores.entries()){const g=season.schedule[i]!;if(score.id!==g.id||score.date!==g.date||score.level!==g.level||score.home!==g.home||score.away!==g.away||score.gameNumber!==g.gameNumber||![score.hs,score.as,score.innings].every(integer)||score.hs<0||score.as<0||score.hs===score.as||score.innings<1)return false;}
  if(season.rosterTransactions)validateUSRosterTransactionBook(season.rosterTransactions);
  validateUSPlayingMarket(s);
  if(season.prospectRanking){validateUSProspectRanking(season.prospectRanking);if(season.prospectRanking.year!==s.year||season.prospectRanking.publishedOn>=season.registration.opening)return false;}
  for(const [id,a] of Object.entries(season.firstMajorAppearances??{}))if(!season.players[id]||!validISODate(a.date)||Number(a.date.slice(0,4))!==s.year||!clubIds.has(a.clubId)||![...season.scores,...(season.postseason?.scores??[])].some(g=>g.level==='MLB'&&g.date===a.date&&(g.home===a.clubId||g.away===a.clubId)))return false;
  for(const club of season.clubs){
   const ids=Object.values(season.organizations[club.id]!).flat(),designated=Object.entries(season.rosterTransactions?.designated??{}).filter(([,d])=>d.clubId===club.id).map(([id])=>id),owned=[...ids,...designated];
   if(new Set(owned).size!==owned.length||owned.length!==s.personnel.rights[club.id]!.length||owned.some(id=>!s.personnel.rights[club.id]!.includes(id))||designated.some(id=>s.personnel.reserve40[club.id]!.includes(id)||s.personnel.contracts[id]?.kind!=='major'))return false;
  }
  if(Object.values(season.rosterTransactions?.designated??{}).some(d=>!season.clubs.some(c=>c.id===d.clubId)))return false;
  for(const level of US_LEVELS)if(!object(season.lines[level])||Object.entries(season.lines[level]).some(([id,line])=>!season.players[id]||!clubIds.has(line.teamId)||!finiteTree(line)))return false;
  if(!object(season.arms)||!object(season.rotation)||!finiteTree(season.arms)||!finiteTree(season.rotation))return false;
  const reg=season.registration;
  if(!reg||reg.opening!==fresh.registration.opening||reg.closing!==fresh.registration.closing||reg.through!==null&&(!validISODate(reg.through)||reg.through<reg.opening||reg.through>reg.closing)||!object(reg.players))return false;
  for(const [id,rows] of Object.entries(reg.players)){
   if(!season.players[id]||!Array.isArray(rows))return false;
   for(const [i,row] of rows.entries())if(!validISODate(row.from)||!validISODate(row.through)||row.from>row.through||row.from<reg.opening||!reg.through||row.through>reg.through||!['active','majorIL','designated','optioned','minor','unattached'].includes(row.status)||i>0&&row.from!==addCalendarDays(rows[i-1]!.through,1))return false;
  }
  if(season.qualification&&JSON.stringify(season.qualification)!==JSON.stringify(calculateUSQualification(season,season.qualification.secondHalfStart)))return false;
  if(season.postseasonEligibility){
   const snapshot=season.postseasonEligibility;
   const majors=majorUSSeasonView(season).clubs;
   if(snapshot.cutoff!==`${s.year}-08-31`||!reg.through||reg.through<snapshot.cutoff||!object(snapshot.clubs)||Object.keys(snapshot.clubs).length!==majors.length)return false;
   for(const club of majors){const ids=snapshot.clubs[club.id];if(!Array.isArray(ids)||ids.length>40||new Set(ids).size!==ids.length||ids.some(id=>!season.players[id]))return false;}
  }
  if(season.postseason&&(!season.postseasonEligibility||JSON.stringify(season.postseason.eligibility)!==JSON.stringify(season.postseasonEligibility)||!checkUSMajorPostseason(season.postseason,majorUSSeasonView(season))))return false;
  if(season.minorPostseasons&&(!object(season.minorPostseasons)||Object.entries(season.minorPostseasons).some(([level,post])=>!MINOR_LEVELS.includes(level as never)||post.level!==level||!checkUSM1Postseason(post,season))))return false;
  if(season.historicalMinorPostseason&&!checkUSHistoricalMinorPostseason(season.historicalMinorPostseason,season))return false;
  if(season.liveAdministration){assertUSLiveSeasonAdministration(season.liveAdministration,season);validateUSPayrollLedger(season.liveAdministration.payroll);}
  return true;
 }catch(error){onError?.(error);return false;}
}
