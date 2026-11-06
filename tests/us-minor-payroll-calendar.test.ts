import {expect,it} from 'vitest';
import {createT0MinorPayrollCalendar,salaryT0MinorPlayer,salaryUSMinorSegments,usThanksgiving,type T0MinorSeasonDates} from '../src/leagues/us/minor-payroll-calendar';
import type {MinorLevel} from '../src/leagues/us/types';
const dates:Record<MinorLevel,T0MinorSeasonDates>={AAA:{opening:'2026-04-01',lastGame:'2026-09-20'},AA:{opening:'2026-04-01',lastGame:'2026-09-20'},'High-A':{opening:'2026-04-01',lastGame:'2026-09-20'},A:{opening:'2026-04-01',lastGame:'2026-09-20'},Rookie:{opening:'2026-06-01',lastGame:'2026-08-31'}};
it('uses official spring and Thanksgiving boundaries with a separate Rookie paid season',()=>{
 const c=createT0MinorPayrollCalendar(2026,'2026-03-26',dates);
 expect(c.springOpening).toBe('2026-02-11');expect(usThanksgiving(2026)).toBe('2026-11-26');expect(c.deadPeriodOpening).toBe('2026-11-21');expect(c.levels.Rookie.paidSeasonOpening).toBe('2026-04-01');expect(c.levels.Rookie.paidSeasonClosing).toBe('2026-08-31');expect(dates.Rookie.opening).toBe('2026-06-01');
 const pay=salaryT0MinorPlayer(c,'2020-07-15','Rookie','minor',710);expect(pay.days).toBe(365);expect(pay.segments.filter(s=>s.kind==='championship')[0]!.days).toBe(153);expect(pay.segments.find(s=>s.kind==='spring')!.days).toBe(49);expect(pay.segments.find(s=>s.kind==='spring')!.weeklyUSD).toBe(660);
});
it('never creates pay before first signing, and excludes major contracts from T0 minor/training pay',()=>{
 const c=createT0MinorPayrollCalendar(2026,'2026-03-26',dates),late=salaryT0MinorPlayer(c,'2026-07-15','A','minor',885);
 expect(late.segments[0]!.from).toBe('2026-07-15');expect(late.segments.some(s=>s.kind==='spring')).toBe(false);expect(late.segments.every(s=>s.from>='2026-07-15')).toBe(true);
 const major=salaryT0MinorPlayer(c,'2020-07-15','AAA','major',1250);expect(major).toMatchObject({segments:[],days:0,usd:0});
 expect(salaryT0MinorPlayer(c,'2027-01-15','Rookie','minor',710).usd).toBe(0);
});
it('preserves a higher negotiated championship guarantee without applying it to unrelated training weeks',()=>{
 const c=createT0MinorPayrollCalendar(2026,'2026-03-26',dates),pay=salaryT0MinorPlayer(c,'2020-07-15','AA','minor',1500);
 expect(pay.segments.find(p=>p.kind==='championship')!.weeklyUSD).toBe(1500);expect(pay.segments.find(p=>p.kind==='spring')!.weeklyUSD).toBe(660);expect(pay.segments.find(p=>p.kind==='offSite')!.weeklyUSD).toBe(260);
 const n=pay.segments.reduce((sum,p)=>sum+p.days*p.weeklyUSD,0);expect(pay.usd).toBe(Math.round(n/7*100)/100);
});
it('rejects overlapping dated assignments and short paid-season templates instead of fabricating extra games',()=>{
 expect(()=>salaryUSMinorSegments([{kind:'championship',level:'AA',from:'2026-04-01',through:'2026-04-07',weeklyUSD:1040},{kind:'championship',level:'AAA',from:'2026-04-07',through:'2026-04-14',weeklyUSD:1250}])).toThrow();
 expect(()=>createT0MinorPayrollCalendar(2026,'2026-03-26',{...dates,Rookie:{opening:'2026-06-01',lastGame:'2026-06-30'}})).toThrow();
 expect(()=>salaryUSMinorSegments([{kind:'spring',from:'2026-02-11',through:'2026-02-17',weeklyUSD:659}])).toThrow();
});
