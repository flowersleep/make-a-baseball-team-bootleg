import type {USAnnualResults} from './annual-results';
import type {USSeason} from './season';
import type {USPlayingPhase} from './state';
import type {USLiveSeasonAdministration} from './live-season-administration';
import type {USPayrollReceipt,USPayrollLedger} from './payroll-ledger';

/** Frozen observed results remain separate from next year's mutable players and roster. */
export interface USCompletedSeason {
 year:number;phase:USPlayingPhase;endedOn:string;clubIds:string[];
 results:USAnnualResults;scores:USSeason['scores'];qualification:NonNullable<USSeason['qualification']>;
 postseason:NonNullable<USSeason['postseason']>;
 minorPostseasons?:USSeason['minorPostseasons'];historicalMinorPostseason?:USSeason['historicalMinorPostseason'];
 administration:USLiveSeasonAdministration;payrollReceipt:USPayrollReceipt;
 /** The full observed accounting year is distinct from season-ending game
  * activity. Preserve it for next-year tax/Rule5 evidence after winter is gone. */
 financialPayroll?:{ledger:USPayrollLedger;releasedObligations:import('./roster-transactions').USReleasedObligation[];calendars?:Record<string,import('./payroll-ledger').USPayrollClubCalendar>};
 retired:string[];financialPending:('payroll'|'payrollIncomplete'|'economy')[];
 awards?:import('./award-career').USSeasonAwards;
}
