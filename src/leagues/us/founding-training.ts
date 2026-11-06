/** F-camp, adopted 2026-10-29. Training and contractual pay are observed without
 * inventing affiliate games, active-list days, service or contract-season credit. */
import {createT0MinorPayrollCalendar} from './minor-payroll-calendar';
import {createUSPayrollClubCalendar,type USPayrollClubCalendar} from './payroll-ledger';
import type {USSetup} from './state';
import {MINOR_LEVELS,USRuleError} from './types';
import {validISODate} from './calendar';
export interface USFoundingTraining {
 policy:'F-camp';year:number;rosters:Record<string,string[]>;calendars:Record<string,USPayrollClubCalendar>;
}
export function createUSFoundingTraining(setup:USSetup):USFoundingTraining {
 const year=setup.foundingYear;
 const date=(v:string)=>{const d=`${year}-${v.slice(5)}`;if(!validISODate(d))throw new USRuleError('calendar');return d};
 // These dates are the approved, editable D1 templates, not fabricated games.
 const dates=Object.fromEntries(MINOR_LEVELS.map(level=>[level,{opening:date(setup.calendars[level].opening),lastGame:date(setup.calendars[level].closing)}])) as Parameters<typeof createT0MinorPayrollCalendar>[2];
 const opening=date(setup.calendars.MLB.opening),closing=date(setup.calendars.MLB.closing),calendar=createUSPayrollClubCalendar(opening,closing,createT0MinorPayrollCalendar(year,opening,dates));
 return {policy:'F-camp',year,rosters:Object.fromEntries(setup.expansion.map(c=>[c.id,[]])),calendars:Object.fromEntries(setup.expansion.map(c=>[c.id,structuredClone(calendar)]))};
}
