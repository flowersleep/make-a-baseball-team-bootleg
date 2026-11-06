import {expect,it} from 'vitest';
import {usPersonnelFixture} from './fixtures/us-game';
import {createUSPayrollLedger,recordUSPayrollDay,payrollAssignment} from '../src/leagues/us/payroll-ledger';
import {createUSWinterPayroll,observeUSWinterPayrollBefore} from '../src/leagues/us/winter-payroll';
import {addCalendarDays} from '../src/leagues/us/calendar';
import type {USFirstEntryRecord} from '../src/leagues/us/entry-record';
it('separates outgoing fall pay from a new minor contract and preserves January pay after save/load',()=>{
 const fixture=usPersonnelFixture(),personnel=fixture.personnel,club=Object.keys(personnel.rights)[0]!,id=fixture.organizations[club]!.Rookie[0]!;
 // Only one contract is needed for this ledger test; no game roster is simulated.
 for(const c of Object.keys(personnel.rights)){personnel.rights[c]=c===club?[id]:[];personnel.reserve40[c]=[];}
 for(const pid of Object.keys(personnel.contracts))if(pid!==id){delete personnel.contracts[pid];personnel.players[pid]!.status='freeAgent';personnel.players[pid]!.teamId=null;}
 const c=personnel.contracts[id]!;c.majorSalaryGuaranteed=false;c.signedOn='2020-07-15';
 const entries={[id]:{firstSignedOn:'2020-07-15'} as USFirstEntryRecord},l=createUSPayrollLedger(2026);
 for(let day=l.opening;day<='2026-10-28';day=addCalendarDays(day,1))recordUSPayrollDay(l,day,{[id]:payrollAssignment(c,2026,'2020-07-15','Rookie','active')});
 const input={personnel,entries,organizations:fixture.organizations,placements:{[id]:'Rookie' as const}};
 let winter=observeUSWinterPayrollBefore(createUSWinterPayroll(l),{...input,transactionDate:'2026-11-09'});
 expect(winter.ledgers[2026]!.through).toBe('2026-11-08');
 personnel.contracts[id]={clubId:club,kind:'minor',signedYear:2027,signedOn:'2026-11-09',majorSalaryGuaranteed:false,salaries:[{year:2027,majorUSD:780000,minorWeeklyUSD:1040}],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false};
 winter=observeUSWinterPayrollBefore(winter,{...input,transactionDate:'2027-01-01'});
 expect(winter.through).toBe('2026-12-31');expect(winter.ledgers[2027]!.through).toBeNull();
 winter=JSON.parse(JSON.stringify(winter));
 winter=observeUSWinterPayrollBefore(winter,{...input,transactionDate:'2027-01-26'});
 expect(winter.ledgers[2026]!.through).toBe('2026-12-31');expect(winter.ledgers[2027]!.through).toBe('2027-01-25');
 expect(winter.ledgers[2026]!.players[id]!.at(-1)).toMatchObject({from:'2026-11-09',through:'2026-12-31',trainingOnly:true,minorWeeklyUSD:0});
 expect(winter.ledgers[2027]!.players[id]![0]).toMatchObject({from:'2027-01-01',through:'2027-01-25',minorWeeklyUSD:1040});
 const resumed=observeUSWinterPayrollBefore(JSON.parse(JSON.stringify(winter)),{...input,transactionDate:'2027-01-27'});expect(resumed.ledgers[2027]!.players[id]).toHaveLength(1);expect(resumed.ledgers[2027]!.through).toBe('2027-01-26');
 expect(()=>observeUSWinterPayrollBefore(winter,{...input,transactionDate:'2027-01-25'})).toThrow();
});
