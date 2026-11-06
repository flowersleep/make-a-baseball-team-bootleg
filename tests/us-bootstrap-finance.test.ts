import {expect,it} from 'vitest';
import {createUSClubNames} from '../src/leagues/us/names';
import {createUSHistoryCheckpoint} from '../src/leagues/us/historical-initializer';
import {replenishUSHistoricalPlayers,maintainUSHistoricalFixedRoster,US_HISTORY_POLICY_KEY} from '../src/leagues/us/historical-runtime';
import {forecastUSBootstrapFinance,commitUSBootstrapFinance} from '../src/leagues/us/bootstrap-finance';
import {createUSCashLedger,usCashBalance} from '../src/leagues/us/cash-ledger';
it('records 30 explicit F-est forecasts without creating an actual game, salary payment or professional season',()=>{
 const clubs=createUSClubNames('forecast',[{id:'new-a',league:'A',division:'east',city:{ko:'새도시',en:'New City',ja:'新都市'}},{id:'new-b',league:'B',division:'west',city:{ko:'새도시',en:'New City',ja:'新都市'}}]).filter(c=>!['new-a','new-b'].includes(c.id));
 const s=createUSHistoryCheckpoint({seed:'forecast',foundingYear:2026,clubs,policyKey:US_HISTORY_POLICY_KEY});replenishUSHistoricalPlayers(s);maintainUSHistoricalFixedRoster(s);
 const before=JSON.stringify(s),prior=Object.fromEntries(clubs.map(c=>[c.id,{consecutiveTaxYears:0,consecutiveSecondSurchargeYears:0}]));
 const forecast=forecastUSBootstrapFinance({year:s.year,seed:s.seed,clubs,personnel:s.personnel,entries:s.entries,organizations:s.organizations,previousTax:prior});
 expect(JSON.stringify(s)).toBe(before);expect(Object.keys(forecast.clubs)).toHaveLength(30);expect(s.archives).toEqual([]);expect(s.payroll).toBeUndefined();
 expect(Object.values(forecast.clubs).every(c=>c.input.attendance===81*20000&&c.players.length===175&&c.input.payroll>0&&c.input.minorPayroll>0)).toBe(true);
 const cash=createUSCashLedger(Object.fromEntries(clubs.map(c=>[c.id,{date:`${s.year}-01-01`,usd:70_000_000,receiptId:'A-standard',basis:'approvedInitialCapital' as const}]))),settled=commitUSBootstrapFinance(cash,forecast);
 expect(settled.settlements).toHaveLength(30);expect(settled.settlements.every(r=>r.basis==='F-est-budget-forecast')).toBe(true);
 for(const club of clubs)expect(usCashBalance(settled,club.id)).toBe(70_000_000+forecast.clubs[club.id]!.result.net);
 expect(()=>commitUSBootstrapFinance(settled,forecast)).toThrow();
});
