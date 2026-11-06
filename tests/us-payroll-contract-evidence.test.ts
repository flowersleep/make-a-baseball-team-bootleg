import {expect,it} from 'vitest';
import {recordUSPayrollContractEvidence} from '../src/leagues/us/payroll-contract-evidence';
import {createUSPayrollLedger,recordUSPayrollDay,validateUSPayrollLedger} from '../src/leagues/us/payroll-ledger';
import type {USDContract} from '../src/leagues/us/personnel';
const contract=():USDContract=>({clubId:'old',kind:'major',signedYear:2026,signedOn:'2025-11-09',salaries:[2026,2027].map(year=>({year,majorUSD:10000000,minorWeeklyUSD:0,minorAnnualUSD:127100})),signingBonusUSD:0,majorSalaryGuaranteed:true,noTrade:false,waivedExpansionProtection:false});
it('retains dated old/new terms and release evidence after the live contract is replaced or deleted',()=>{
 const ledger=createUSPayrollLedger(2026),c=contract();
 recordUSPayrollDay(ledger,'2026-01-01',{});recordUSPayrollContractEvidence(ledger,'2026-01-01','2026-01-01',{p:c});
 recordUSPayrollDay(ledger,'2026-01-02',{});recordUSPayrollContractEvidence(ledger,'2026-01-02','2026-01-02',{p:c});
 expect(ledger.contractEvidence!.players.p).toHaveLength(1);
 c.clubId='new';c.salaries[1]!.majorUSD=12000000;
 recordUSPayrollDay(ledger,'2026-01-03',{});recordUSPayrollContractEvidence(ledger,'2026-01-03','2026-01-03',{p:c});
 recordUSPayrollDay(ledger,'2026-01-04',{});recordUSPayrollContractEvidence(ledger,'2026-01-04','2026-01-04',{});
 const saved=JSON.parse(JSON.stringify(ledger));validateUSPayrollLedger(saved);
 expect(saved.contractEvidence.players.p).toMatchObject([{from:'2026-01-01',through:'2026-01-02',contract:{clubId:'old',salaries:[{majorUSD:10000000},{majorUSD:10000000}]}},{from:'2026-01-03',through:'2026-01-03',contract:{clubId:'new',salaries:[{majorUSD:10000000},{majorUSD:12000000}]}},{from:'2026-01-04',through:'2026-01-04',contract:null}]);
});
it('starts evidence on a legacy resume date without rewriting earlier unknown terms',()=>{
 const ledger=createUSPayrollLedger(2026);recordUSPayrollDay(ledger,'2026-01-01',{});recordUSPayrollDay(ledger,'2026-01-02',{});
 recordUSPayrollContractEvidence(ledger,'2026-01-02','2026-01-02',{p:contract()});validateUSPayrollLedger(ledger);
 expect(ledger.contractEvidence!.from).toBe('2026-01-02');expect(ledger.contractEvidence!.players.p![0]!.from).toBe('2026-01-02');
 const before=JSON.stringify(ledger);expect(()=>recordUSPayrollContractEvidence(ledger,'2026-01-01','2026-01-02',{p:contract()})).toThrow();expect(JSON.stringify(ledger)).toBe(before);
 const bad=JSON.parse(before);bad.contractEvidence.through='2026-01-01';expect(()=>validateUSPayrollLedger(bad)).toThrow();
});
