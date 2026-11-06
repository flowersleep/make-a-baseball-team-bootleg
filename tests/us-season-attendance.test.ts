import {it,expect} from 'vitest';
import {createUSSeasonAttendance} from '../src/leagues/us/season-attendance';
import type {USScore} from '../src/leagues/us/season';
it('uses the record before each regular game and saves reproducible neutral-price postseason gate',()=>{
 const regular:USScore[]=[{id:'g1',date:'2026-03-26',level:'MLB',home:'a',away:'b',hs:5,as:0,innings:9},{id:'g2',date:'2026-03-27',level:'MLB',home:'a',away:'b',hs:1,as:0,innings:9}];
 const input={seed:'gate',year:2026,clubIds:['a','b'],regular,postseason:[{...regular[1]!,id:'p1',date:'2026-10-01'}]};
 const original=JSON.stringify(input),out=createUSSeasonAttendance(input);expect(createUSSeasonAttendance(JSON.parse(original))).toEqual(out);expect(JSON.stringify(input)).toBe(original);
 input.regular[0]!.hs=0;input.regular[0]!.as=5;
 const changed=createUSSeasonAttendance(input);expect(changed.regular.g1).toBe(out.regular.g1);expect(changed.regular.g2).toBeLessThan(out.regular.g2!);expect(changed.postseason.p1).toBeLessThan(out.postseason.p1!);
 expect(Object.values(out.regular).every(n=>n>0&&n<=35000)).toBe(true);
});
