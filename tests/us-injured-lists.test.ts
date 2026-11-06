import {expect,it} from 'vitest';
import {checkMajorRoster,type USRosterPlayer} from '../src/leagues/us/roster';
import {minimumUSMajorILReturnDate,validUSMajorInjuredList,type USMajorInjuredList} from '../src/leagues/us/injured-lists';

const healthy=():USRosterPlayer[]=>Array.from({length:39},(_,i)=>({id:`p${i}`,role:i<13?'pitcher':'position',on40:true,active:i<26,majorIL:null}));
const injured=(role:USRosterPlayer['role'],majorIL:USMajorInjuredList,on40=true):USRosterPlayer=>({id:'injured',role,on40,active:false,majorIL});

it('counts a diagnosed concussion on40 for either role without occupying an active place',()=>{
 for(const role of ['position','pitcher','twoWay'] as const){
  const p=injured(role,{days:7,diagnosis:'concussion'}),roster=[...healthy(),p],before=JSON.stringify(roster);
  expect(checkMajorRoster(roster,false,false)).toBe(true);
  expect(checkMajorRoster([...healthy(),{...p,active:true}],false,false)).toBe(false);
  expect(checkMajorRoster([...healthy(),{...p,on40:false}],false,false)).toBe(false);
  expect(JSON.stringify(roster)).toBe(before);
 }
});

it('rejects undiagnosed concussion lists, unsupported durations and malformed JSON membership',()=>{
 for(const bad of [{days:7},{days:7,diagnosis:'shoulder'},{days:0},{days:42},{days:'60'},false,undefined]){
  expect(checkMajorRoster([...healthy(),injured('position',bad as USMajorInjuredList)],false,false)).toBe(false);
 }
 for(const field of ['active','on40'])expect(checkMajorRoster([...healthy(),{...injured('position',{days:10}),[field]:1}],false,false)).toBe(false);
});

it('preserves10/15 role restrictions and only exempts60 from the reserve limit',()=>{
 expect(validUSMajorInjuredList('position',{days:10})).toBe(true);
 expect(validUSMajorInjuredList('pitcher',{days:10})).toBe(false);
 expect(validUSMajorInjuredList('twoWay',{days:10})).toBe(false);
 expect(validUSMajorInjuredList('twoWay',{days:15})).toBe(true);
 expect(validUSMajorInjuredList('position',{days:15})).toBe(false);
 const forty=[...healthy(),{...injured('position',{days:10}),id:'other'}];
 expect(checkMajorRoster([...forty,injured('pitcher',{days:60},false)],false,false)).toBe(true);
 expect(checkMajorRoster([...forty,injured('pitcher',{days:15})],false,false)).toBe(false);
 expect(checkMajorRoster([...healthy(),injured('pitcher',{days:60})],false,false)).toBe(false);
});

it('retains elapsed short-list days on transfer and starts preseason60-day time at opening',()=>{
 expect(minimumUSMajorILReturnDate(10,'2026-06-04','2026-03-26')).toBe('2026-06-14');
 expect(minimumUSMajorILReturnDate(15,'2026-06-04','2026-03-26')).toBe('2026-06-19');
 expect(minimumUSMajorILReturnDate(60,'2026-06-04','2026-03-26')).toBe('2026-08-03');
 expect(minimumUSMajorILReturnDate(60,'2026-02-20','2026-03-26')).toBe('2026-05-25');
 expect(minimumUSMajorILReturnDate(7,'2028-02-27','2028-03-26')).toBe('2028-03-05');
 expect(()=>minimumUSMajorILReturnDate(10,'2026-02-30','2026-03-26')).toThrow('US_RULE:calendar');
 expect(()=>minimumUSMajorILReturnDate(60,'2025-10-01','2026-03-26')).toThrow('US_RULE:calendar');
 expect(()=>minimumUSMajorILReturnDate(60,'9999-12-01','9999-03-26')).toThrow('US_RULE:calendar');
 expect(()=>minimumUSMajorILReturnDate(42 as 60,'2026-06-04','2026-03-26')).toThrow('US_RULE:roster');
});
