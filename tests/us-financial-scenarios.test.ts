import {expect,it} from 'vitest';
import {SCENARIOS} from '../src/league/scenarios';
import {usFinanceProfile,usClubFinance,usGlobalCrowdScenario} from '../src/leagues/us/scenario-finance';
import {usScenarioProgress,type USScenarioGoalContext} from '../src/leagues/us/scenario-goals';
import {seasonEconomy} from '../src/leagues/us/economy';
import {usAttendance} from '../src/leagues/us/attendance';
import {createUSSeasonAttendance} from '../src/leagues/us/season-attendance';
import {usSetupFixture} from './fixtures/us-game';
import {makeUSSave} from '../src/leagues/us/save';
import {parseSave,serializeSave} from '../src/save/format';
import {validUSGameState} from '../src/leagues/us/save-check';
import type {USCompletedSeason} from '../src/leagues/us/completed-season';
import {reviewedUSWinterBudgets} from '../src/leagues/us/live-winter';

it('keeps original Korean factors and applies the chosen US financial profile only to the user',()=>{
 expect(SCENARIOS.find(s=>s.id==='recession')).toMatchObject({money:{fund:.7,payroll:.75,support:.75},titleWithin:5});
 expect(SCENARIOS.find(s=>s.id==='unpopular')).toMatchObject({money:{support:.85},crowd:.72,titleWithin:5});
 const s=usSetupFixture();s.setup.scenario='recession';s.setup.scenarioRulesVersion=1;
 expect(usClubFinance(s,s.userClub)).toEqual({cash:49000000,payrollBudget:93750000,annualOwnerSupport:26250000});
 expect(usClubFinance(s,'us:cpu')).toEqual({cash:70000000,payrollBudget:125000000,annualOwnerSupport:35000000});
 expect(usFinanceProfile('lean','recession')).toEqual({cash:28000000,payrollBudget:56250000,annualOwnerSupport:15000000});
 expect(usFinanceProfile('ambitious','unpopular')).toEqual({cash:100000000,payrollBudget:175000000,annualOwnerSupport:42500000});
 expect(usGlobalCrowdScenario(s)).toBeUndefined();s.setup.scenario='unpopular';expect(usGlobalCrowdScenario(s)).toBe('unpopular');
});
it('carries the reduced support into F-start proration and E-rev0 without changing actual expenses',()=>{
 const input={profile:'standard' as const,phase:'founding' as const,foundingPeriod:{year:2028,startedOn:'2028-07-02'},homeGames:0,attendance:0,payroll:5000000,minorPayroll:8000000,signingBonuses:1000000,tax:0,construction:0,postseasonNet:0};
 const plain=seasonEconomy(input),recession=seasonEconomy({...input,scenario:'recession'}),unpopular=seasonEconomy({...input,scenario:'unpopular'});
 expect(recession.support).toBe(13125000);expect(unpopular.support).toBe(14875000);expect(recession.expenses).toEqual(plain.expenses);expect(recession.income).toBe(0);
 const prep=seasonEconomy({...input,phase:'preparation',foundingPeriod:undefined,scenario:'recession'});expect(prep.support).toBe(26250000);expect(prep.income).toBe(0);
});
it('applies demand before capacity, shares saved noise and covers other clubs and postseason',()=>{
 const g={seed:'gate-scenario',gameId:'g',date:'2026-06-07',wins:60,losses:0,interest:0,priceMultiplier:1,capacity:35000,baseline:35000,visitorBaseline:20000};
 expect(usAttendance(g)).toBe(35000);expect(usAttendance({...g,scenario:'unpopular'})).toBeGreaterThan(35000*.72);
 const regular=[{id:'a',date:'2026-04-01',level:'MLB' as const,home:'cpu-a',away:'cpu-b',hs:1,as:0,innings:9}],postseason=[{...regular[0]!,id:'b',date:'2026-10-01'}];
 const input={seed:'saved',year:2026,clubIds:['cpu-a','cpu-b'],regular,postseason},plain=createUSSeasonAttendance(input),scenario=createUSSeasonAttendance({...input,scenario:'unpopular'});
 expect(scenario.regular.a!/plain.regular.a!).toBeCloseTo(.72,4);expect(scenario.postseason.b!/plain.postseason.b!).toBeCloseTo(.72,4);expect(scenario.scenario).toBe('unpopular');
 expect(createUSSeasonAttendance(JSON.parse(JSON.stringify({...input,scenario:'unpopular'})))) .toEqual(scenario);
 expect(plain).not.toHaveProperty('scenario');
});
it('persists explicit new-game mechanics and preserves an unmarked legacy save without rewriting it',()=>{
 const s=usSetupFixture();s.setup.scenario='recession';const legacy=serializeSave(makeUSSave(s));
 expect(usClubFinance(s,s.userClub)).toEqual(usFinanceProfile('standard'));expect(usScenarioProgress(s)).toBeNull();expect(serializeSave(parseSave(legacy))).toBe(legacy);
 s.setup.scenarioRulesVersion=1;expect(validUSGameState(s)).toBe(true);const restored=parseSave(serializeSave(makeUSSave(s))).snapshot!.state as typeof s;expect(restored).toEqual(s);expect(usClubFinance(restored,s.userClub).cash).toBe(49000000);
 s.setup.scenario='fantasy';expect(validUSGameState(s)).toBe(false);s.setup.scenario='recession';(s.setup as any).scenarioRulesVersion=2;expect(validUSGameState(s)).toBe(false);
});
const result=(year:number,winner:string,phase:USCompletedSeason['phase']='regular')=>({year,phase,clubIds:['us:user','other'],postseason:{champion:winner}} as USCompletedSeason);
function challenge(entry:'immediate'|'afterMinors'='immediate'):USScenarioGoalContext {
 const s=usSetupFixture();return {...s,year:2040,setup:{...s.setup,scenario:'recession',scenarioRulesVersion:1,entry},records:{completedSeasons:[]}};
}
it('judges only observed participating seasons with source gold/silver/bronze thresholds',()=>{
 for(const [ordinal,medal] of [[1,'gold'],[2,'gold'],[3,'silver'],[4,'silver'],[5,'bronze']] as const){
  const s=challenge('afterMinors');s.records!.completedSeasons=[result(2025,'us:user','foundingSeason'),result(2026,'us:user','preparation'),...Array.from({length:ordinal},(_,i)=>result(2027+i,i===ordinal-1?'us:user':'other'))];
  expect(usScenarioProgress(s)).toMatchObject({firstMajorYear:2027,deadlineYear:2031,completedSeasons:ordinal,status:'won',medal,wonYear:2027+ordinal-1});
  expect(usScenarioProgress(JSON.parse(JSON.stringify(s)))).toEqual(usScenarioProgress(s));
 }
});
it('keeps the first verdict while free play continues and refuses gaps or future trophies',()=>{
 const s=challenge();s.records!.completedSeasons=Array.from({length:6},(_,i)=>result(2026+i,i===5?'us:user':'other'));
 expect(usScenarioProgress(s)).toMatchObject({status:'lost',completedSeasons:6});expect(usScenarioProgress(s)).not.toHaveProperty('medal');
 s.records!.completedSeasons=[result(2026,'us:user'),result(2027,'other')];expect(usScenarioProgress(s)).toMatchObject({status:'won',wonYear:2026,medal:'gold'});
 s.records!.completedSeasons=[result(2027,'us:user')];expect(()=>usScenarioProgress(s)).toThrow();
 s.records!.completedSeasons=[result(2026,'us:user')];s.year=2025;expect(()=>usScenarioProgress(s)).toThrow();
});
it('uses the scenario ceiling when reserving next-year FA budgets without reducing a contract',()=>{
 const s=usSetupFixture();s.setup.scenario='recession';s.setup.scenarioRulesVersion=1;
 const winter={...s,phase:'offseason',year:2026,records:{budget:{cash:{version:1,opening:Object.fromEntries(s.clubs.map(c=>[c.id,{date:'2026-01-01',usd:70000000,receiptId:c.id,basis:'approvedInitialCapital'}])),payments:[],settlements:[]}}},offseason:{plans:[],decisions:{}},personnel:{contracts:{},reserve40:Object.fromEntries(s.clubs.map(c=>[c.id,[]]))}} as any;
 const budgets=reviewedUSWinterBudgets(winter);
 expect(budgets[s.userClub]!.payrollLimitUSD).toBe(93750000);expect(budgets['us:cpu']!.payrollLimitUSD).toBe(125000000);
});
