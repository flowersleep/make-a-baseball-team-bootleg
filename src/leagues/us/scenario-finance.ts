/** Apply the source scenario only to a newly opted-in US game. Missing version
 * means a legacy save whose prior money must not be silently recalculated. */
import {SOURCE_FINANCIAL_SCENARIOS,isFinancialScenario,type FinancialScenario} from '../../league/financial-scenario-rules';
import {US_FINANCE_PROFILES,type USFinanceProfile} from './rules';
import type {USScenario} from './state';
import {USRuleError} from './types';
export interface USScenarioFinanceContext {userClub:string;setup:{profile:USFinanceProfile;scenario:USScenario;scenarioRulesVersion?:1}}
export function usAppliedFinancialScenario(s:USScenarioFinanceContext,clubId=s.userClub):FinancialScenario|undefined {
 if(s.setup.scenarioRulesVersion!==undefined&&(s.setup.scenarioRulesVersion!==1||!isFinancialScenario(s.setup.scenario)))throw new USRuleError('contract');
 return s.setup.scenarioRulesVersion===1&&clubId===s.userClub&&isFinancialScenario(s.setup.scenario)?s.setup.scenario:undefined;
}
export function usFinanceProfile(profile:USFinanceProfile,scenario?:FinancialScenario):{cash:number;payrollBudget:number;annualOwnerSupport:number} {
 if(!Object.hasOwn(US_FINANCE_PROFILES,profile)||scenario!==undefined&&!isFinancialScenario(scenario))throw new USRuleError('contract');
 const base=US_FINANCE_PROFILES[profile],money=scenario?SOURCE_FINANCIAL_SCENARIOS[scenario].money:undefined;
 return {cash:Math.round(base.cash*(money?.fund??1)),payrollBudget:Math.round(base.payrollBudget*(money?.payroll??1)),annualOwnerSupport:Math.round(base.annualOwnerSupport*(money?.support??1))};
}
export const usClubFinance=(s:USScenarioFinanceContext,clubId:string)=>usFinanceProfile(clubId===s.userClub?s.setup.profile:'standard',usAppliedFinancialScenario(s,clubId));
export const usGlobalCrowdScenario=(s:USScenarioFinanceContext):'unpopular'|undefined=>usAppliedFinancialScenario(s)==='unpopular'?'unpopular':undefined;
