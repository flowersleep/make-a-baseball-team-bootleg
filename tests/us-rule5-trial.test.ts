import {expect,it} from 'vitest';
import {emptyUSRosterTransactionBook,validateUSRosterTransactionBook} from '../src/leagues/us/roster-transactions';
import {prepareUSRule5Trials,observeUSRule5TrialDay,usRule5TrialCompletion,usRule5TrialKey} from '../src/leagues/us/rule5-trial';
import type {USRule5Pick} from '../src/leagues/us/rule5-session';
import {addCalendarDays} from '../src/leagues/us/calendar';
const pick:USRule5Pick={id:'p',fromClub:'old',toClub:'new',phase:'major',round:1,feeUSD:100000,date:'2026-12-09'};
it('records only actual attending days, preserves gaps and resumes a15day trial through JSON',()=>{
 let b=emptyUSRosterTransactionBook();prepareUSRule5Trials(b,[pick],'2027-03-26','2027-02-02');
 for(let i=0;i<16;i++){
  const day=addCalendarDays('2027-02-22',i);observeUSRule5TrialDay(b,day,new Map(i===4?[]:[['p',i<10?'new':'claiming']]));
  if(i===8){b=JSON.parse(JSON.stringify(b));validateUSRosterTransactionBook(b);}
  if(i<15)expect(usRule5TrialCompletion(b,'p',pick.date,day)).toBeNull();
 }
 expect(usRule5TrialCompletion(b,'p',pick.date,'2027-03-09')).toEqual({completedOn:'2027-03-09',receiptId:`rule5-trial:${usRule5TrialKey('p',pick.date)}`});
 const r=b.rule5Trials![usRule5TrialKey('p',pick.date)]!;expect(r.days).toHaveLength(15);expect(r.days.some(d=>d.date==='2027-02-26')).toBe(false);expect(r.days.at(-1)?.clubId).toBe('claiming');
 const saved=JSON.stringify(b);observeUSRule5TrialDay(b,'2027-03-10',new Map([['p','claiming']]));expect(JSON.stringify(b)).toBe(saved);
});
it('does not backfill an older save or manufacture a new trial for a minor pick',()=>{
 const b=emptyUSRosterTransactionBook();prepareUSRule5Trials(b,[pick,{...pick,id:'minor',phase:'minor',feeUSD:24000}],'2027-03-26','2027-03-01');
 observeUSRule5TrialDay(b,'2027-02-28',new Map([['p','new']]));expect(Object.keys(b.rule5Trials!)).toHaveLength(1);expect(b.rule5Trials![usRule5TrialKey('p',pick.date)]!.days).toEqual([]);
 observeUSRule5TrialDay(b,'2027-03-01',new Map([['p','new']]));prepareUSRule5Trials(b,[pick],'2027-03-26','2027-02-22');expect(b.rule5Trials![usRule5TrialKey('p',pick.date)]!.observedFrom).toBe('2027-03-01');
 expect(usRule5TrialCompletion(b,'p',pick.date,'2027-03-26')).toBeNull();
});
it('distinguishes spring and regular days and rejects duplicate or forged saved evidence',()=>{
 const b=emptyUSRosterTransactionBook();prepareUSRule5Trials(b,[pick],'2027-03-26','2027-03-25');
 observeUSRule5TrialDay(b,'2027-03-25',new Map([['p','new']]));observeUSRule5TrialDay(b,'2027-03-26',new Map([['p','new']]));observeUSRule5TrialDay(b,'2027-03-26',new Map([['p','new']]));
 const r=b.rule5Trials![usRule5TrialKey('p',pick.date)]!;expect(r.days.map(d=>d.kind)).toEqual(['spring','regular']);validateUSRosterTransactionBook(b);
 const bad=structuredClone(b);bad.rule5Trials![usRule5TrialKey('p',pick.date)]!.days[1]!.kind='spring';expect(()=>validateUSRosterTransactionBook(bad)).toThrow();
 r.days.push({...r.days[1]!});expect(()=>validateUSRosterTransactionBook(b)).toThrow();
});
