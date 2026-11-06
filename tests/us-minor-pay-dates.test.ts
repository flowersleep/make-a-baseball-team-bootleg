import {it,expect} from 'vitest';
import {minorSalaryForDates,type MinorDatedPaidPeriod} from '../src/leagues/us/minor-contracts';
it('accrues only dated assignments on or after signing, rounds once and survives serialization',()=>{
 const periods:MinorDatedPaidPeriod[]=[{from:'2026-02-01',through:'2026-03-01',kind:'spring'},{from:'2026-04-01',through:'2026-07-20',kind:'championship',level:'AAA'}];
 const pay=minorSalaryForDates('2026-07-15',periods);expect(pay).toEqual({days:6,usd:1071.43});
 expect(minorSalaryForDates('2026-07-15',JSON.parse(JSON.stringify(periods)))).toEqual(pay);
 expect(minorSalaryForDates('2026-07-21',periods)).toEqual({days:0,usd:0});
});
it('rejects overlapping or invalid assignment dates instead of paying a day twice',()=>{
 const p:MinorDatedPaidPeriod={kind:'championship',level:'AA',from:'2026-07-15',through:'2026-07-20'};
 expect(()=>minorSalaryForDates('2026-07-15',[p,{...p,from:'2026-07-20',through:'2026-07-21'}])).toThrow();
 expect(()=>minorSalaryForDates('2026-02-30',[p])).toThrow();
 expect(()=>minorSalaryForDates('2026-01-15',[{...p,from:'2026-07-21'}])).toThrow();
});
