import {beforeAll,expect,it} from 'vitest';
import {createUSClubNames} from '../src/leagues/us/names';
import {createUSHistoryCheckpoint} from '../src/leagues/us/historical-initializer';
import {replenishUSHistoricalPlayers,US_HISTORY_POLICY_KEY} from '../src/leagues/us/historical-runtime';
import {projectUSHistoricalBudget,historicalUSPayrollTemplates} from '../src/leagues/us/historical-budget-planning';
import type {USPersonnel} from '../src/leagues/us/personnel';
import {US_LEVELS} from '../src/leagues/us/player-supply';
const clubs=createUSClubNames('budget-projection',[{id:'new-a',league:'A',division:'east',city:{ko:'새도시',en:'New City',ja:'新都市'}},{id:'new-b',league:'B',division:'west',city:{ko:'새도시',en:'New City',ja:'新都市'}}]).filter(c=>!['new-a','new-b'].includes(c.id));
let personnel:USPersonnel,id:string;
beforeAll(()=>{
 const s=createUSHistoryCheckpoint({seed:'budget-projection',foundingYear:2026,clubs,policyKey:US_HISTORY_POLICY_KEY});replenishUSHistoricalPlayers(s);personnel=s.personnel;
 for(const c of Object.values(personnel.contracts))c.salaries[0]!.year=1996;
 id=personnel.rights[clubs[0]!.id]![0]!;personnel.rights[clubs[0]!.id]=personnel.rights[clubs[0]!.id]!.filter(p=>p!==id);personnel.players[id]!.status='freeAgent';personnel.players[id]!.teamId=null;delete personnel.contracts[id];
});
it('prices source-based future assignments without creating contracts, careers or actual payroll',()=>{
 const before=JSON.stringify(personnel),p=projectUSHistoricalBudget({seed:'budget-projection',year:1996,clubs,personnel,minorFreeAgentIds:[id]});
 expect(JSON.stringify(personnel)).toBe(before);expect(p.basis).toBe('H1-source-roster-projection');expect(Object.keys(p.targetLevels[id]!)).toHaveLength(30);
 expect(Object.values(p.provisionalEntrants).flat()).toHaveLength(1);
 expect(Object.values(p.organizations).every(o=>Object.values(o).flat().length===175)).toBe(true);
 expect(Object.keys(p.placements)).toHaveLength(5249);expect(Object.values(p.minorCommittedPayroll).every(c=>c['1996']!>0&&c['1997']===0)).toBe(true);
 expect(p.minorVacancyReservations[clubs[0]!.id]!['1996']).toHaveLength(1);
 expect(p.minorVacancyReservations[clubs[0]!.id]!['1996']![0]!.usd).toBeGreaterThan(0);
 expect(Object.values(p.targetLevels[id]!).every(l=>US_LEVELS.filter(level=>level!=='MLB').includes(l))).toBe(true);
});
it('uses actual historical affiliate calendars and never assumes future postseason attendance',()=>{
 const a=historicalUSPayrollTemplates(clubs,2027),b=historicalUSPayrollTemplates(clubs,2028);
 expect(Object.keys(a)).toHaveLength(30);expect(a[clubs[0]!.id]!.minor.year).toBe(2027);expect(b[clubs[0]!.id]!.minor.year).toBe(2028);
 // Both accepted complex schedules end July 23; distinct leagues need not have
 // different dates. Rookie payroll begins with A, before Rookie games begin.
 expect(Object.values(a).every(c=>c.minor.levels.Rookie.paidSeasonClosing==='2027-07-23'&&c.minor.levels.Rookie.paidSeasonOpening===c.minor.levels.A.paidSeasonOpening)).toBe(true);
});
