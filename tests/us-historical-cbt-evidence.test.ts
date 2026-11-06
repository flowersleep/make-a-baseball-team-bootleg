import {expect,it} from 'vitest';
import {historicalUSCBT} from '../src/leagues/us/historical-finance';
import {settleUSClubCBT} from '../src/leagues/us/cbt-accounting';
import {createUSFixedFinancialPolicy} from '../src/leagues/us/financial-policy';
import {closingUSLiveCBT} from '../src/leagues/us/live-closing-tax';
import type {USHistoryCheckpoint} from '../src/leagues/us/historical-initializer';
import type {USDContract,USPersonnel} from '../src/leagues/us/personnel';
import type {USPayrollReceipt} from '../src/leagues/us/payroll-ledger';
import type {USGameState} from '../src/leagues/us/state';

// Accounting fixture, not a generated league. The two UPCs deliberately have
// different cash and tax bases so a face-value or split-pay regression is visible.
const guaranteed:USDContract={clubId:'club',kind:'major',signedYear:2025,signedOn:'2024-11-09',majorSalaryGuaranteed:true,signingBonusUSD:6000000,noTrade:false,waivedExpansionProtection:false,salaries:[2025,2026,2027].map((year,i)=>({year,majorUSD:10000000*(i+1),minorWeeklyUSD:0,minorAnnualUSD:127100}))};
const split:USDContract={...guaranteed,signedYear:2026,signedOn:'2025-11-09',majorSalaryGuaranteed:false,signingBonusUSD:0,salaries:[{year:2026,majorUSD:780000,minorWeeklyUSD:0,minorAnnualUSD:127100}]};
function fixture(){
 const prior={tax:{nextConsecutiveTaxYears:0,nextConsecutiveSecondSurchargeYears:0}};
 const s={seed:'historical-tax-proof',year:2026,clubs:[{id:'club'}],season:{registration:{opening:'2026-03-26'},postseason:{champion:'club'}},budget:{actuals:[],forecasts:[{clubs:{club:{cbt:prior}}}]}} as unknown as USHistoryCheckpoint;
 const p={contracts:{g:structuredClone(guaranteed),s:structuredClone(split)}} as unknown as USPersonnel;
 const pay={year:2026,players:{g:{majorUSD:20000000,minorSplitUSD:0},s:{majorUSD:390000,minorSplitUSD:63550}}} as unknown as USPayrollReceipt;
 return {s,p,pay};
}
it('archives the exact historical per-contract basis without changing salary, benefits or assessed tax',()=>{
 const {s,p,pay}=fixture(),before=JSON.stringify({s,p,pay}),r=historicalUSCBT(s,p,pay).club!;
 const legacy=settleUSClubCBT({year:2026,clubId:'club',contracts:[{id:'g',valueUSD:22000000,receiptId:'g'},{id:'s',valueUSD:453550,receiptId:'s'}],adjustments:[],benefits:createUSFixedFinancialPolicy(2026,30).benefits,previousConsecutiveTaxYears:0,previousConsecutiveSecondSurchargeYears:0});
 const {contractValues,...totals}=r;expect(totals).toEqual(legacy);
 expect(contractValues!.find(v=>v.id==='g')!.valuation).toMatchObject({aavUSD:22000000,yearWeights:{2025:1,2026:1,2027:1}});
 expect(contractValues!.find(v=>v.id==='s')).toMatchObject({contract:split,valueUSD:453550});
 expect(JSON.stringify({s,p,pay})).toBe(before);
 p.contracts.g!.salaries[1]!.majorUSD=90000000;expect(r.contractValues![0]!.contract).toEqual(guaranteed);
});
it('uses the archived historical valuation after JSON load in the following live year',()=>{
 const {s,p,pay}=fixture(),prior=JSON.parse(JSON.stringify(historicalUSCBT(s,p,pay).club));
 const live={year:2027,clubs:[{id:'club'}],closingContracts:{g:guaranteed},closingSeason:{registration:{opening:'2027-03-26',closing:'2027-09-27'}},records:{budget:{ownership:{players:{g:{events:[]}}},forecasts:[],actuals:[{year:2026,cbt:{club:prior}}]},completedSeasons:[{year:2027,payrollReceipt:{players:{g:{majorUSD:30000000,minorSplitUSD:0}}}}]}} as unknown as Extract<USGameState,{phase:'offseason'}>;
 const r=closingUSLiveCBT(live).club!;expect(r.salaryValueUSD).toBe(22000000);expect(r.contractValues![0]!.valuation).toEqual(prior.contractValues[0].valuation);
});
it('rejects retained contract provenance for another club, year or Minor UPC',()=>{
 const base={year:2026,clubId:'club',contracts:[{id:'p',valueUSD:1,receiptId:'test',contract:split}],adjustments:[],benefits:createUSFixedFinancialPolicy(2026,30).benefits,previousConsecutiveTaxYears:0,previousConsecutiveSecondSurchargeYears:0};
 for(const contract of [{...split,clubId:'other'},{...split,kind:'minor' as const},{...split,salaries:[{...split.salaries[0]!,year:2025}]}])expect(()=>settleUSClubCBT({...base,contracts:[{...base.contracts[0]!,contract}]})).toThrow();
});
