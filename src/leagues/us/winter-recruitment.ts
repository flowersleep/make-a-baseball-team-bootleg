/** Reuse the same L2/RC1 transactions in winter without reopening a completed
 * season or crediting game activity. The facade is never saved as a played year. */
import type {USGameState,USPlayingState} from './state';
import type {USMarketContext} from './market-context';
import {US_LEVELS} from './player-supply';
import {createUSLiveSeasonAdministration} from './live-season-administration';
import {advanceUSRecruitment,type USRecruitmentAction} from './recruitment-actions';
import {planUSAnnualContracts,usAnnualDecisionPersonnel} from './annual-contracts';
import {suggestedUSContractDecision} from './contract-review';
import {registrationLedger} from './service-ledger';
import {USRuleError} from './types';
import {MINOR_WEEKLY_USD_2026} from './minor-contracts';
import {refreshUSLiveMarketBudgets} from './live-market-budgets';
import {synchronizeUSRule5Lists} from './live-rule5-changes';
import {admitUSWinterReleasedPlayers} from './live-market-entrants';
type Winter=Extract<USGameState,{phase:'offseason'}>;
export function usWinterRecruitmentView(s:USMarketContext):USPlayingState {
 const w=s.winter,year=Number(s.date.slice(0,4));if(!w||!w.payroll.ledgers[year])throw new USRuleError('calendar');
 if(s.playing)return {...s.playing,date:s.date,personnel:s.personnel,records:s.records,season:{...s.playing.season,organizations:w.organizations,rosterTransactions:w.transactions,liveAdministration:{...s.playing.season.liveAdministration!,payroll:w.payroll.ledgers[year]!,through:w.payroll.through}}};
 const a=createUSLiveSeasonAdministration(year);a.through=w.payroll.through;a.payroll=w.payroll.ledgers[year]!;
 return {...s,phase:s.previousPhase,year,season:{...s.closingSeason,organizations:w.organizations,rosterTransactions:w.transactions,foundingTraining:year===s.year?w.foundingTraining:undefined,liveAdministration:a,registration:year===s.year?s.closingSeason.registration:registrationLedger(`${year}-03-26`,`${year}-09-27`)}};
}
export function advanceUSWinterRecruitment(source:Winter,action:USRecruitmentAction):Winter {
 const result=advanceUSRecruitment(usWinterRecruitmentView(source),action),w=result.winter!;
 w.organizations=result.season.organizations;w.transactions=result.season.rosterTransactions??w.transactions;
 w.foundingTraining=result.season.foundingTraining;
 const ledger=result.season.liveAdministration!.payroll;w.payroll.ledgers[ledger.year]=ledger;
 const {season:_season,phase:_phase,...base}=result;
 const s={...source,...base,phase:'offseason' as const,year:source.year,records:result.records!,winter:w};
 for(const [club,ids] of Object.entries(s.personnel.rights))for(const id of ids){const level=US_LEVELS.find(l=>w.organizations[club]?.[l].includes(id))??(w.foundingTraining?.rosters[club]?.includes(id)?'Rookie':undefined);if(level&&!s.placements[id])s.placements[id]=level}
 for(const id of Object.keys(s.placements))if(!s.personnel.contracts[id])delete s.placements[id];
 if(s.offseason.stage==='contracts'){
  const plans=planUSAnnualContracts(usAnnualDecisionPersonnel(s.personnel,s.offseason.earlyReleased),s.records.annualBook,s.year),ids=new Set(plans.map(p=>p.id));
  s.offseason={...s.offseason,plans,decisions:Object.fromEntries(Object.entries(s.offseason.decisions).filter(([id])=>ids.has(id))),formerClubs:Object.fromEntries(plans.map(p=>[p.id,s.offseason.formerClubs[p.id]??{clubId:p.clubId,continuousClubSince:s.personnel.careers[p.id]!.continuousClubSince}]))};
  for(const p of plans)if(!s.offseason.decisions[p.id])s.offseason.decisions[p.id]=suggestedUSContractDecision(s,p);
 }else{
  // A first Minor UPC signed after the annual batch is still controlled next
  // year. Append its minimum salary, without a new negotiation or term credit.
  for(const [id,c] of Object.entries(s.personnel.contracts))if(!source.personnel.contracts[id]&&c.kind==='minor'&&c.signedYear===s.year&&!c.salaries.some(r=>r.year===s.year+1)){
   const l=s.placements[id];if(!l||l==='MLB'||l==='Reserve')throw new USRuleError('roster');
   c.salaries.push({year:s.year+1,majorUSD:780000,minorWeeklyUSD:Math.max(c.salaries.at(-1)!.minorWeeklyUSD,MINOR_WEEKLY_USD_2026[l])});
  }
 }
 refreshUSLiveMarketBudgets(s);synchronizeUSRule5Lists(s);admitUSWinterReleasedPlayers(s);w.events.push({date:s.date,kind:'recruitment'});return s;
}
