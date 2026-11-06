import {describe,it,expect} from 'vitest';
import {createUSInternationalNegotiationCalendar,completeUSInternationalNegotiation,validateUSInternationalNegotiationCalendar} from '../src/leagues/us/international-calendar';
describe('approved I-week calendar',()=>{
 it('keeps seven-day anchor, leap-year dates, explicit final date, and no pre-founding rounds',()=>{
  const s=createUSInternationalNegotiationCalendar(2028,'2028-02-01');
  expect(s.dates[0]).toBe('2028-02-05');expect(s.dates).toContain('2028-03-04');expect(s.dates.at(-1)).toBe('2028-12-15');
  for(let i=1;i<s.dates.length-1;i++)expect((Date.parse(s.dates[i]!)-Date.parse(s.dates[i-1]!))/86400000).toBe(7);
  let current=s;for(const date of s.dates)current=completeUSInternationalNegotiation(JSON.parse(JSON.stringify(current)),date);
  expect(current.completed).toEqual(s.dates);expect(()=>completeUSInternationalNegotiation(current,s.dates.at(-1)!)).toThrow();
 });
 it('rejects missing or reordered saved negotiations',()=>{
  const s=createUSInternationalNegotiationCalendar(2026,'2026-01-15');
  expect(()=>completeUSInternationalNegotiation(s,'2026-01-22')).toThrow();
  expect(()=>validateUSInternationalNegotiationCalendar({...s,completed:['2026-01-22']})).toThrow();
 });
});
