import {afterEach,expect,it,vi} from 'vitest';
vi.mock('../src/content/flags',()=>({clubContentEnabled:()=>true}));
import {loadSave} from './helpers';
import {setEra} from '../src/league/era';
import {investmentProblem} from '../src/league/club-investments';
import {campusActionProblem} from '../src/league/club-campus';
import {cityProjectProblem} from '../src/league/club-city';
import {limitedClubIncome} from '../src/league/club-scenario-limits';
import {SCENARIOS} from '../src/league/scenarios';
import {SOURCE_FINANCIAL_SCENARIOS} from '../src/league/financial-scenario-rules';
afterEach(()=>{setEra(null);vi.unstubAllEnvs();});
it.each(['kbo','npb','mlb'] as const)('keeps reduced income/attendance scenarios from buying new income sources in %s',league=>{
 vi.stubEnv('VITE_LEAGUES','npb,mlb');const s=loadSave('2.0.83');setEra({league});s.phase='offseason';s.user!.fund=1e9;
 for(const scenario of ['recession','unpopular','ulleung'] as const){
  s.user!.settings.scenario=scenario;s.user!.scenario={status:'active'};
  expect(limitedClubIncome(s)).toBe(true);
  for(const id of ['patchSponsor','jerseyDrop','concert','solarRoof','seasonPackage','youthField'])expect(investmentProblem(s,id)).toBe('scenario');
  // Insurance compensates an actual cost; it is not a new attendance or profit grant.
  expect(investmentProblem(s,'propertyCover')).toBeNull();
  expect(investmentProblem(s,'overseasReports')).toBeNull();
  expect(campusActionProblem(s,{op:'build',building:'partyDeck',site:'stadium',x:0,y:0,turned:false})).toBe('scenario');
  // Test-only independent flag: the city guard must still enforce the active goal.
  s.user!.independent=2026;s.user!.city={goodwill:100,projects:[]};
  expect(['scenario','closed']).toContain(cityProjectProblem(s,'plaza'));
  delete s.user!.independent;
  s.user!.scenario.status='won';expect(investmentProblem(s,'patchSponsor')).toBeNull();
 }
});
it('leaves every other original scenario goal and multiplier untouched',()=>{
 const s=loadSave('2.0.83');s.phase='offseason';s.user!.fund=1e9;setEra(s);
 const before=JSON.stringify({definitions:SCENARIOS,financial:SOURCE_FINANCIAL_SCENARIOS});
 for(const def of SCENARIOS){s.user!.settings.scenario=def.id;s.user!.scenario={status:'active'};
  if(['recession','unpopular','ulleung'].includes(def.id))continue;
  expect(limitedClubIncome(s)).toBe(false);expect(investmentProblem(s,'patchSponsor')).toBeNull();
 }
 expect(JSON.stringify({definitions:SCENARIOS,financial:SOURCE_FINANCIAL_SCENARIOS})).toBe(before);
});
