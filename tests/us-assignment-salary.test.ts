import {expect,it} from 'vitest';
import {remainingUSAssignmentSalary} from '../src/leagues/us/assignment-salary';
import {createT0MinorPayrollCalendar,type T0MinorSeasonDates} from '../src/leagues/us/minor-payroll-calendar';
import type {USDContract} from '../src/leagues/us/personnel';
import type {MinorLevel} from '../src/leagues/us/types';
const window=(year:number)=>({majorOpening:`${year}-03-26`,majorClosing:`${year}-09-27`});
const calendar=(year:number)=>createT0MinorPayrollCalendar(year,window(year).majorOpening,Object.fromEntries(['AAA','AA','High-A','A','Rookie'].map(l=>[l,{opening:`${year}-${l==='Rookie'?'06':'04'}-01`,lastGame:`${year}-${l==='Rookie'?'08-31':'09-20'}`}])) as Record<MinorLevel,T0MinorSeasonDates>);
const c:USDContract={clubId:'x',kind:'major',signedYear:2026,signedOn:'2026-01-01',salaries:[{year:2026,majorUSD:1_860_000,minorWeeklyUSD:0,minorAnnualUSD:173_000},{year:2027,majorUSD:3_720_000,minorWeeklyUSD:0,minorAnnualUSD:346_000}],signingBonusUSD:1234,noTrade:false,waivedExpansionProtection:false,majorSalaryGuaranteed:true};
it('compares only unearned salary while retaining future guaranteed years and the assignment day',()=>{
 const saved=JSON.stringify(c);
 expect(remainingUSAssignmentSalary(c,'2026-02-01','AAA',{},window)).toBe(5_580_000);
 expect(remainingUSAssignmentSalary(c,'2026-09-27','AAA',{},window)).toBe(3_730_000);
 expect(remainingUSAssignmentSalary(c,'2026-09-28','AAA',{},window)).toBe(3_720_000);
 expect(remainingUSAssignmentSalary(c,'2028-01-01','AAA',{},window)).toBe(0);
 expect(JSON.stringify(c)).toBe(saved);
});
it('uses the actual affiliate pay denominator and the higher negotiated split guarantee',()=>{
 const calendars={2026:calendar(2026),2027:calendar(2027)},split={...c,majorSalaryGuaranteed:false};
 expect(remainingUSAssignmentSalary(split,'2026-09-20','AAA',calendars,window)).toBe(347_000);
 expect(remainingUSAssignmentSalary(split,'2026-09-21','AAA',calendars,window)).toBe(346_000);
 const weekly={...split,salaries:[{year:2026,majorUSD:1_860_000,minorWeeklyUSD:14000,minorAnnualUSD:1}]};
 expect(remainingUSAssignmentSalary(weekly,'2026-09-20','AAA',calendars,window)).toBe(2000);
 expect(()=>remainingUSAssignmentSalary(split,'2026-05-01','AAA',{},window)).toThrow();
 expect(()=>remainingUSAssignmentSalary({...c,majorSalaryGuaranteed:undefined},'2026-05-01','AAA',calendars,window)).toThrow();
});
