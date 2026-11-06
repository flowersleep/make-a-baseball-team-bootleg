import type {USGameState} from './state';
import {validISODate} from './calendar';
import {planUSAnnualContracts,usReserveSalaryFloors,usAnnualDecisionPersonnel} from './annual-contracts';
import {validateUSDContract} from './personnel';
import {validateUSFAMarket} from './free-agency';
import {validateUSMinorFAMarket} from './minor-free-agency';
import {validateUSOffseasonCash} from './offseason-session';
import {validateUSPayrollLedger} from './payroll-ledger';
import {US_LEVELS} from './player-supply';
import {MINOR_LEVELS} from './types';
import {validateUSLiveWinter} from './live-winter';

/** Winter retains the completed rosters even after retirement and FA change ownership. */
export function validUSOffseasonState(s:Extract<USGameState,{phase:'offseason'}>,onError?:(error:unknown)=>void):boolean {
 try {
  validateUSLiveWinter(s);
  const o=s.offseason,old=s.closingSeason,a=old.liveAdministration,arch=s.records.completedSeasons?.find(r=>r.year===s.year);
  const completed=s.winter?.completedMarket;
  if(!!o.market?.continuation!==!!completed||!!o.minorMarket?.continuation!==!!completed)return false;
  if(completed){
   const prior=completed.session;
   if(!validISODate(completed.completedOn)||completed.completedOn>s.date||prior.stage!=='complete'||prior.completedYear!==s.year||!prior.market?.closed||!prior.minorMarket?.closed||prior.market.continuation||prior.minorMarket.continuation||prior.pendingMinorFreeAgents.length||prior.market.seed!==s.seed||prior.market.year!==s.year+1||prior.market.userClubId!==s.userClub||!o.market||!o.minorMarket||o.market.continuation!.lastRoundOn>s.date||o.minorMarket.continuation!.lastRoundOn>s.date)return false;
   validateUSFAMarket(prior.market);validateUSMinorFAMarket(prior.minorMarket);validateUSOffseasonCash(prior);
   const opened=new Date(Date.parse(completed.completedOn)+86400000).toISOString().slice(0,10);
   if(o.market.continuation!.openedOn!==opened||o.minorMarket.continuation!.openedOn!==opened||prior.market.openingDate!==o.market.openingDate||prior.minorMarket.openingDate!==o.minorMarket.openingDate)return false;
  }
  if(!['foundingSeason','preparation','regular'].includes(s.previousPhase)||!validISODate(s.date)||Number(s.date.slice(0,4))<s.year||Number(s.date.slice(0,4))>s.year+1||!o||o.version!==1||o.completedYear!==s.year||!['contracts','freeAgency','complete'].includes(o.stage)||!a||!a.through||s.date<a.through||!arch||arch.phase!==s.previousPhase||!s.records.annualBook.closedSeasons?.includes(s.year))return false;
  if(old.next!==old.schedule.length||old.scores.length!==old.schedule.length||!old.postseason?.champion||!old.qualification||(old.participatingClubs?.length===30?!old.historicalMinorPostseason?.completed:MINOR_LEVELS.some(l=>!old.minorPostseasons?.[l]?.champion)))return false;
  validateUSPayrollLedger(a.payroll);
  if(a.year!==s.year||a.payroll.year!==s.year||a.through!==a.payroll.through)return false;
  const ids=new Set(o.plans.map(p=>p.id));
  if(ids.size!==o.plans.length||o.plans.some(p=>!s.personnel.players[p.id]||!s.clubs.some(c=>c.id===p.clubId)||p.year!==s.year+1)||Object.keys(o.decisions).some(id=>!ids.has(id))||o.plans.some(p=>o.formerClubs[p.id]?.clubId!==p.clubId))return false;
  // A previous winter's unsigned players remain in this market. They have a
  // former club but no new annual renewal plan in the just-completed season.
  const candidates=new Set([...(o.market?.order??[]),...(o.minorMarket?.order??[]),...o.pendingMinorFreeAgents]);
  if(Object.entries(o.formerClubs).some(([id,c])=>!s.personnel.players[id]||!s.clubs.some(t=>t.id===c.clubId)||!Number.isSafeInteger(c.continuousClubSince)||!ids.has(id)&&!candidates.has(id)))return false;
  if(Object.entries(s.placements).some(([id,l])=>!s.personnel.players[id]||l!=='Reserve'&&!US_LEVELS.includes(l)))return false;
  for(const [id,c] of Object.entries(s.closingContracts)){if(!s.personnel.players[id])return false;validateUSDContract(c);}
  for(const [id,c] of Object.entries(o.earlyReleased??{})){
   const plan=o.plans.find(p=>p.id===id);
   if(!s.winter||plan?.status!=='majorFreeAgent'||plan.clubId!==c.clubId||JSON.stringify(c)!==JSON.stringify(s.closingContracts[id]))return false;
  }
  for(const [id,d] of Object.entries(o.decisions)){
   if(d.id!==id||!['keep','freeAgency','nonTender','continueMinor','renew'].includes(d.action))return false;
   const p=o.plans.find(p=>p.id===id)!;
   if(d.action==='keep'&&p.status!=='signed'||d.action==='freeAgency'&&!['majorFreeAgent','minorFreeAgent'].includes(p.status)||d.action==='nonTender'&&!['preArbitration','arbitration'].includes(p.status)||d.action==='continueMinor'&&p.status!=='minorControlled'||d.action==='renew'&&!['preArbitration','arbitration'].includes(p.status))return false;
   if(d.action==='renew'){
    validateUSDContract(d.contract);const floor=usReserveSalaryFloors(d.salaryCut),r=d.contract.salaries[0]!;
    if(d.contract.clubId!==p.clubId||r.year!==p.year||r.majorUSD<floor.majorUSD||(r.minorAnnualUSD??0)<floor.minorAnnualUSD)return false;
   }
   if(d.action==='continueMinor'&&(d.salary.year!==p.year||![d.salary.majorUSD,d.salary.minorWeeklyUSD].every(n=>Number.isFinite(n)&&n>=0)))return false;
  }
  if(o.stage==='contracts'){
   const plans=planUSAnnualContracts(usAnnualDecisionPersonnel(s.personnel,o.earlyReleased),s.records.annualBook,s.year);
   const byId=new Map(plans.map(p=>[p.id,p]));
   if(o.market||o.minorMarket||o.pendingMinorFreeAgents.length||plans.length!==o.plans.length||o.plans.some(p=>JSON.stringify(byId.get(p.id))!==JSON.stringify(p)))return false;
  }else{
   if(!o.market||!s.records.annualBook.appliedYears.includes(s.year+1)||Object.keys(o.decisions).length!==ids.size)return false;
   validateUSFAMarket(o.market);if(o.minorMarket)validateUSMinorFAMarket(o.minorMarket);validateUSOffseasonCash(o);
   if(o.minorMarket&&(o.market.openingDate!==o.minorMarket.openingDate||o.market.round!==o.minorMarket.round&&!(o.market.round===o.minorMarket.round+1&&!!o.minorMarket.pendingRoster?.length)))return false;
   if(o.market.seed!==s.seed||o.market.year!==s.year+1||o.market.userClubId!==s.userClub||o.stage==='complete'&&(!o.market.closed||o.minorMarket&&!o.minorMarket.closed||o.pendingMinorFreeAgents.length))return false;
  }
  return true;
 }catch(error){onError?.(error);return false;}
}
