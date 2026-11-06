import {expect,it} from 'vitest';
import {usCBTCalendar,usCBTContractYear} from '../src/leagues/us/cbt-calendar';
it('keeps CBT contract years separate from the cash year across December and January',()=>{
 expect(usCBTContractYear('2025-12-01')).toBe(2025);expect(usCBTContractYear('2025-12-02')).toBe(2026);
 expect(usCBTContractYear('2026-01-01')).toBe(2026);expect(usCBTContractYear('2026-12-01')).toBe(2026);expect(usCBTContractYear('2026-12-02')).toBe(2027);
 expect(usCBTCalendar(2026)).toEqual({year:2026,opening:'2025-12-02',closing:'2026-12-01',assessmentDate:'2026-12-02',paymentDeadline:'2027-01-21'});
});
it('validates dates and keeps the named statutory deadlines without inventing weekend shifts',()=>{
 expect(usCBTContractYear('2028-02-29')).toBe(2028);expect(usCBTCalendar(2028).paymentDeadline).toBe('2029-01-21');
 for(const date of ['2027-02-29','2026-13-01','2026-12-32','no-date'])expect(()=>usCBTContractYear(date)).toThrow();
 for(const year of [1000,9999,2026.5,NaN])expect(()=>usCBTCalendar(year)).toThrow();
});
