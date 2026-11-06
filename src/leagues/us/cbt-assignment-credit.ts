/** The valuation determines timing; payment evidence determines credit. This
 * adapter makes no cash payment and does not choose automatic/manual controls. */
import {validateUSCBTAssignmentTaxReceipt,type USCBTAssignmentTaxReceipt} from './cbt-assignment-valuation';
import {calculateUSCBTOvercharge,type USCBTPaidAssessment} from './cbt-overcharge';

export function usCBTAssignmentCreditEvidence(assignment:USCBTAssignmentTaxReceipt,paidAssessments:USCBTPaidAssessment[]):Parameters<typeof calculateUSCBTOvercharge>[0] {
 validateUSCBTAssignmentTaxReceipt(assignment);
 const evidence={clubId:assignment.fromClub,assignmentYear:assignment.year,reconciliation:structuredClone(assignment.reconciliation),paidAssessments:structuredClone(paidAssessments),assignmentTiming:{date:assignment.date,window:structuredClone(assignment.assignorValue.assignedOut!.window)}};
 calculateUSCBTOvercharge(evidence);return evidence;
}
