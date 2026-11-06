import {it,expect} from 'vitest';
import {dateSchedule,addCalendarDays,validISODate} from '../src/leagues/us/calendar';
import {registrationLedger,registerDay,playerYearService,recordUSOptionExit} from '../src/leagues/us/service-ledger';
it('keeps confirmed fixture counts and avoids excluded dates or duplicate day assignments',()=>{
 const rounds=Array.from({length:3},(_,i)=>[{id:'g'+i,round:i,home:'a',away:'b'}]);
 const dated=dateSchedule(rounds,{opening:'2026-03-26',closing:'2026-03-30',excluded:['2026-03-28']});
 expect(dated.map(g=>g.date)).toEqual(['2026-03-26','2026-03-27','2026-03-30']);
 expect(()=>dateSchedule(rounds,{opening:'2026-03-26',closing:'2026-03-27',excluded:[]})).toThrow();
 expect(validISODate('2026-02-29')).toBe(false);expect(validISODate('2028-02-29')).toBe(true);
});
it('excludes the recorded short-option release/outright exception and flags unknown legacy transactions',()=>{
 const l=registrationLedger('2026-04-01','2026-04-30');
 for(let i=0;i<30;i++)registerDay(l,addCalendarDays(l.opening,i),{released:i<10?'optioned':'unattached',retained:i<10?'optioned':'minor',returned:i<10?'optioned':i===15?'active':'unattached'});
 recordUSOptionExit(l,'released',{date:'2026-04-11',kind:'unconditionalRelease'});recordUSOptionExit(l,'returned',{date:'2026-04-11',kind:'outright'});
 expect(playerYearService(l,'released')).toMatchObject({service:{days:0},optionCreditEvidence:'excluded'});
 expect(playerYearService(l,'retained')).toMatchObject({service:{days:10},optionCreditEvidence:'recorded'});
 expect(playerYearService(l,'returned')).toMatchObject({service:{days:11},optionCreditEvidence:'notNeeded'});
 const legacy=structuredClone(l);delete legacy.optionExits;
 expect(playerYearService(legacy,'released')).toMatchObject({service:{days:10},optionCreditEvidence:'unverifiedLegacy'});
 expect(()=>recordUSOptionExit(legacy,'released',{date:'2026-04-11',kind:'outright'})).toThrow();
});
it('counts actual roster days including off-days and major IL, once per calendar day',()=>{
 const ledger=registrationLedger('2026-03-26','2026-09-27');
 for(let date=ledger.opening;date<=ledger.closing;date=addCalendarDays(date,1))registerDay(ledger,date,{active:'active',injured:'majorIL',minor:'minor'});
 expect(playerYearService(ledger,'active').service.days).toBe(172);
 expect(playerYearService(ledger,'injured').service.days).toBe(172);
 expect(playerYearService(ledger,'minor').service.days).toBe(0);
 expect(ledger.players.active).toHaveLength(1);
 const frozen=JSON.stringify(ledger);expect(()=>registerDay(ledger,ledger.closing,{active:'active'})).toThrow();expect(JSON.stringify(ledger)).toBe(frozen);
});
it('settles short options only at season close and never credits minor contracts as options',()=>{
 const ledger=registrationLedger('2026-04-01','2026-04-30');
 for(let i=0;i<30;i++){
  registerDay(ledger,addCalendarDays(ledger.opening,i),{short:i<19?'optioned':'active',full:i<20?'optioned':'active',minor:'minor'});
  if(i===18)expect(playerYearService(ledger,'short').service.days).toBe(0);
 }
 expect(playerYearService(ledger,'short')).toMatchObject({service:{days:30},optionYearUsed:false});
 expect(playerYearService(ledger,'full')).toMatchObject({service:{days:10},optionYearUsed:true});
 expect(playerYearService(ledger,'minor').service.days).toBe(0);
});
