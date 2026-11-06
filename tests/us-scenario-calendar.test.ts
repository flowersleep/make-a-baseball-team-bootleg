import {expect,it} from 'vitest';
import {availableUSScenario,defaultUSScenarioYear} from '../src/leagues/us/scenario-setup';
import {era,setEra} from '../src/league/era';
import {US_RULES} from '../src/leagues/us/rules';
import {defaultUSCalendar} from '../src/leagues/us/calendar';
import {startUSHistory} from '../src/leagues/us/history-session';
import {usHistoryYears} from '../src/leagues/us/historical-initializer';
import {usSetupFixture} from './fixtures/us-game';
import {makeUSSave} from '../src/leagues/us/save';
import {parseSave,serializeSave} from '../src/save/format';
import {usScenarioProgress} from '../src/leagues/us/scenario-goals';
import {usClubFinance} from '../src/leagues/us/scenario-finance';

it('uses the original ten-year preset without mutating the source global era or US rules',()=>{
 const before=era();try{
  setEra(-44);expect(defaultUSScenarioYear('past')).toBe(2016);expect(defaultUSScenarioYear('sandbox')).toBe(2026);expect(era()).toBe(-44);expect(US_RULES.baseSeason).toBe(2026);
  expect(availableUSScenario('past')).toBe(true);expect(availableUSScenario('ward')).toBe(false);expect(availableUSScenario('fantasy')).toBe(false);
 }finally{setEra(before)}
});
it('saves the chosen past/custom year and starts the actual history factory on that calendar with unchanged money',()=>{
 for(const year of [2016,2030]){
  const s=usSetupFixture();s.setup.scenario='past';s.year=s.setup.foundingYear=year;
  for(const level of Object.keys(s.setup.calendars) as (keyof typeof s.setup.calendars)[])s.setup.calendars[level]=defaultUSCalendar(year+1,level);
  const restored=parseSave(serializeSave(makeUSSave(s))).snapshot!.state as typeof s,history=startUSHistory(restored);
  expect(restored).toEqual(s);expect(history.history.foundingYear).toBe(year);expect(history.history.year).toBe(year-31);expect(history.history.stage).toBe('bootstrapSeed');expect(history.history.processedGames).toBe(0);
  expect(usHistoryYears(year)).toEqual({bootstrapFrom:year-31,bootstrapThrough:year-12,recordedFrom:year-11,recordedThrough:year-1});
  expect(usScenarioProgress(restored)).toBeNull();expect(usClubFinance(restored,restored.userClub)).toEqual({cash:70000000,payrollBudget:125000000,annualOwnerSupport:35000000});
 }
});
