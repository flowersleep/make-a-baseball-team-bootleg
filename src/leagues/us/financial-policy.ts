/** User-approved B1/P15/T100, 2026-10-28. These are labelled game policy receipts,
 * not a claim that fictional expenses equal real 2026 league expenses. */
import {calculateUSCBTBenefits,type USCBTBenefitsFacts,type USCBTBenefitsReceipt} from './cbt-accounting';
import {settleUSPostseasonFinance,type USPostseasonFinanceReceipt} from './postseason-finance';
import type {USMajorPostseason} from './postseason-flow';
import {USRuleError} from './types';

export interface USApprovedFinancialPolicy {
 version:1;year:number;participants:30|32;receiptId:string;approvedOn:'2026-10-28';
 benefits:USCBTBenefitsReceipt;benefitsBasis:'B1-game-initial'|'B-fixed-game-estimate'|'CBA-prior-actual';
 leagueAssessment:{wc:0.15;ds:0.15;lcs:0.15;ws:0.15};visitorTravelPerGameUSD:100000;
 playerPoolGuaranteeMultiplier:1;
}
/** Omit previousActual only for the first simulated CBT year. Later years must use
 * their saved actual benefit-cost facts; this function never labels a forecast as actual. */
export function createUSApprovedFinancialPolicy(year:number,participants:30|32,previousActual?:Omit<USCBTBenefitsFacts,'participants'|'preArbitrationAllocation'|'policyReceiptId'>):USApprovedFinancialPolicy {
 if(!Number.isSafeInteger(year)||![30,32].includes(participants))throw new USRuleError('contract');
 const receiptId=`US-finance-B1-P15-T100-2026-10-28:${year}:${participants}`;
 const extendedTotalUSD=276861210*1.04**4,baseTotalUSD=207140000;
 const benefits:USCBTBenefitsReceipt=previousActual?calculateUSCBTBenefits({...previousActual,participants,preArbitrationAllocation:'equalPool',policyReceiptId:receiptId}):{baseTotalUSD,extendedTotalUSD,benefitsPerClubUSD:(baseTotalUSD+extendedTotalUSD)/participants,preArbitrationPerClubUSD:50000000/participants,policyReceiptId:receiptId};
 return {version:1,year,participants,receiptId,approvedOn:'2026-10-28',benefits,benefitsBasis:previousActual?'CBA-prior-actual':'B1-game-initial',leagueAssessment:{wc:0.15,ds:0.15,lcs:0.15,ws:0.15},visitorTravelPerGameUSD:100000,playerPoolGuaranteeMultiplier:1};
}
/** B-fixed was adopted on 2026-10-29. Calendar years do not turn the fixed
 * game valuation into observed expenses or compound an unapproved inflation rate. */
export function createUSFixedFinancialPolicy(year:number,participants:30|32):USApprovedFinancialPolicy {
 const initial=createUSApprovedFinancialPolicy(year,participants),receiptId=`US-finance-B1-Bfixed-P15-T100-2026-10-29:${year}:${participants}`;
 return {...initial,receiptId,benefitsBasis:'B-fixed-game-estimate',benefits:{...initial.benefits,policyReceiptId:receiptId}};
}
export function settleUSApprovedPostseasonFinance(postseason:USMajorPostseason,paidAttendanceByGame:Record<string,number>,policy:USApprovedFinancialPolicy):USPostseasonFinanceReceipt {
 if(policy.year!==postseason.year||policy.version!==1||policy.approvedOn!=='2026-10-28'||policy.visitorTravelPerGameUSD!==100000||policy.playerPoolGuaranteeMultiplier!==1||!policy.receiptId)throw new USRuleError('contract');
 const games=postseason.scores.map(g=>{const paidAttendance=paidAttendanceByGame[g.id];if(paidAttendance===undefined)throw new USRuleError('calendar');return {gameId:g.id,paidAttendance,visitorTravelUSD:policy.visitorTravelPerGameUSD};});
 return settleUSPostseasonFinance({postseason,games,leagueAssessment:policy.leagueAssessment,playerPoolGuaranteeMultiplier:policy.playerPoolGuaranteeMultiplier,policyReceiptId:policy.receiptId});
}
