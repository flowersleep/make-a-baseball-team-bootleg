/** The source five-season title challenge, derived from saved observed seasons.
 * There is no second mutable result cache and no inferred historical trophy. */
import {SOURCE_FINANCIAL_SCENARIOS,type FinancialScenario} from '../../league/financial-scenario-rules';
import {usAppliedFinancialScenario,type USScenarioFinanceContext} from './scenario-finance';
import type {USCompletedSeason} from './completed-season';
import {USRuleError} from './types';

export interface USScenarioGoalContext extends USScenarioFinanceContext {
 year:number;
 setup:USScenarioFinanceContext['setup']&{foundingYear:number;entry:'immediate'|'afterMinors'};
 records?:{completedSeasons?:readonly USCompletedSeason[]};
}
export interface USScenarioProgress {
 scenario:FinancialScenario;firstMajorYear:number;deadlineYear:number;completedSeasons:number;
 status:'active'|'won'|'lost';wonYear?:number;medal?:'gold'|'silver'|'bronze';
}
export function usScenarioProgress(s:USScenarioGoalContext):USScenarioProgress|null {
 const scenario=usAppliedFinancialScenario(s);if(!scenario)return null;
 const first=s.setup.foundingYear+(s.setup.entry==='immediate'?1:2),within=SOURCE_FINANCIAL_SCENARIOS[scenario].titleWithin;
 const out:USScenarioProgress={scenario,firstMajorYear:first,deadlineYear:first+within-1,completedSeasons:0,status:'active'};
 const seasons=(s.records?.completedSeasons??[]).filter(r=>r.phase==='regular');
 for(const [i,r] of seasons.entries()){
  if(r.year!==first+i||r.year>s.year||!r.clubIds.includes(s.userClub)||!r.postseason.champion||!r.clubIds.includes(r.postseason.champion))throw new USRuleError('calendar');
  out.completedSeasons++;
  // A resolved source challenge stays resolved while the game continues freely.
  if(out.status!=='active')continue;
  if(r.postseason.champion===s.userClub){
   out.status='won';out.wonYear=r.year;
   out.medal=i+1<=Math.ceil(within*0.4)?'gold':i+1<=Math.ceil(within*0.7)?'silver':'bronze';
  }else if(r.year>=out.deadlineYear)out.status='lost';
 }
 return out;
}
