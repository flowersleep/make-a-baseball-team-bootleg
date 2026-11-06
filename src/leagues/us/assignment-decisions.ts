/** S-value / R-value, adopted 2026-10-29. These decide fictional preferences;
 * CBA eligibility, notice, waivers and payable obligations remain separate. */
import type {Player} from '../../model/types';
import {isPitcher,keepValue} from '../../league/players';
import {quoteUSFAPlayer} from './fa-valuation';
import {USRuleError} from './types';
export interface USAssignmentValueFacts {
 receiptId:string;
 /** Explicit dated contract/payroll projection, excluding sunk signing bonuses. */
 retainedSalaryUSD:number;
 /** Actual CBA entitlement after electing FA, excluding the hypothetical new deal. */
 electionReceivableUSD:number;
 mayRefuse:boolean;mayElectFreeAgency:boolean;
}
export interface USAssignmentValueDecision {
 policy:'S-value';playerId:string;decision:'accept'|'refuse'|'electFreeAgency';
 publicKeepValue:number;weakestSameRoleActiveValue:number|null;
 retainedUtility:number;expectedFAUtility:number;loyalty:number;financialReceiptId:string;
 reason:'activeRoleCompetition'|'retainedValue'|'expectedFAValue'|'noElectionRight';
}
const sameRole=(a:Player,b:Player)=>isPitcher(a)?a.role===b.role:!isPitcher(b)&&a.position===b.position;
export function chooseUSAssignmentResponse(seed:string,year:number,player:Player,activePlayers:readonly Player[],facts:USAssignmentValueFacts):USAssignmentValueDecision {
 if(!seed||!Number.isSafeInteger(year)||!facts.receiptId||![facts.retainedSalaryUSD,facts.electionReceivableUSD].every(n=>Number.isFinite(n)&&n>=0)||typeof facts.mayRefuse!=='boolean'||typeof facts.mayElectFreeAgency!=='boolean')throw new USRuleError('contract');
 const quote=quoteUSFAPlayer(seed,year,player),own=keepValue(player,year),competitors=activePlayers.filter(p=>p.id!==player.id&&sameRole(player,p)).map(p=>keepValue(p,year));
 const weakestSameRoleActiveValue=competitors.length?Math.min(...competitors):null;
 const retainedUtility=facts.retainedSalaryUSD*(1+quote.loyalty),expectedFAUtility=quote.ask+facts.electionReceivableUSD;
 const refusal=facts.mayRefuse&&weakestSameRoleActiveValue!==null&&own>weakestSameRoleActiveValue;
 const election=!refusal&&facts.mayElectFreeAgency&&expectedFAUtility>retainedUtility;
 return {policy:'S-value',playerId:player.id,decision:refusal?'refuse':election?'electFreeAgency':'accept',publicKeepValue:own,weakestSameRoleActiveValue,retainedUtility,expectedFAUtility,loyalty:quote.loyalty,financialReceiptId:facts.receiptId,reason:refusal?'activeRoleCompetition':election?'expectedFAValue':!facts.mayElectFreeAgency&&expectedFAUtility>retainedUtility?'noElectionRight':'retainedValue'};
}
/** A proposal only: the coordinator still performs DFA, actual claims and player
 * responses. A better free agent never erases the incumbent's guarantee. */
export function chooseUSCPUDesignationCandidate(year:number,candidate:Player,reserve:readonly Player[],activeIds:readonly string[]):string|null {
 const value=keepValue(candidate,year);
 return [...reserve].filter(p=>!activeIds.includes(p.id)&&p.id!==candidate.id&&keepValue(p,year)<value).sort((a,b)=>keepValue(a,year)-keepValue(b,year)||a.id.localeCompare(b.id,'en'))[0]?.id??null;
}
