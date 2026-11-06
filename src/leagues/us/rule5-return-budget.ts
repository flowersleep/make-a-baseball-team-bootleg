/** A forecast for an explicit R-pay allocation, never an observed pay receipt. */
import type {USMarketContext} from './market-context';
import type {USDContract} from './personnel';
import type {USRule5SalaryShare} from './rule5-return-salary';
import type {USLevel} from './player-supply';
import {USRuleError} from './types';
import {createUSPayrollLedger,createUSPayrollClubCalendar,payrollAssignment,settleUSPayroll} from './payroll-ledger';
import {usWinterMajorWindow} from './live-roster-context';
export function projectUSRule5ReturnSalary(s:USMarketContext,contract:USDContract,share:USRule5SalaryShare,level:USLevel|'Reserve',year:number){
 const minor=s.offseason.minorMarket?.calendars[share.originalClub]?.[year];if(!minor)throw new USRuleError('calendar');
 const window=usWinterMajorWindow(s,year),calendar=createUSPayrollClubCalendar(window.majorOpening,window.majorClosing,minor),ledger=createUSPayrollLedger(year);
 const from=[`${year}-01-01`,share.from].sort().at(-1)!,through=[`${year}-12-31`,share.through].sort()[0]!;
 if(from>through)throw new USRuleError('calendar');
 const assignment=payrollAssignment({...contract,clubId:share.originalClub},year,contract.signedOn??share.selectedOn,level,'development');
 ledger.through=through;ledger.players[share.playerId]=[{...assignment,rule5Share:share,from,through}];
 const receipt=settleUSPayroll(ledger,{[share.originalClub]:calendar,[share.returningClub]:calendar});
 return {original:receipt.playerClubs?.[share.playerId]?.[share.originalClub],returning:receipt.playerClubs?.[share.playerId]?.[share.returningClub]};
}
