import { amountRational, compare, cbtAmount, cbtDate, cbtId, cbtYear, cents, divide, rational, requireMlbCbtValuation, subtract, sum, valuationError,
  type MlbCbtAmount, type MlbCbtValuation } from './profile-contract-valuation';

export interface MlbCbtOptionDecision {
  eventId: string; agreementId: string; optionId: string; decidedOn: string; choice: 'exercise' | 'decline';
}
interface MlbCbtEvidenceIdentity { id: string; agreementId: string; playerId: string; clubId: string; season: number }
export interface MlbCbtActualPayment extends MlbCbtEvidenceIdentity {
  paidOn: string; kind: 'base-salary' | 'signing-bonus' | 'earned-bonus'; amount: number;
}
export interface MlbCbtPriorAllocation extends MlbCbtEvidenceIdentity {
  assessedOn: string; kind: 'base' | 'earned-bonus' | 'valley'; value: MlbCbtAmount;
}
/** Caller verifies authoritative complete statements; these references cannot prove external cash.
 * Current candidate supports one original club. Assignments require their own attribution consumer. */
export interface MlbCbtActualStatement {
  basis: 'actual'; evidenceId: string; agreementId: string; playerId: string; clubId: string;
  from: string; through: string; completeThrough: true;
  payments: readonly MlbCbtActualPayment[]; allocations: readonly MlbCbtPriorAllocation[];
}
export interface MlbCbtOptionEvaluation {
  version: 1; eventId: string; agreementId: string; optionId: string; choice: 'exercise' | 'decline'; decidedOn: string;
  /** These are valuation rows or signed tax-base adjustments, never salary payments/refunds. */
  rows: { id: string; clubId: string; season: number; kind: 'club-option-base' | 'player-option-base' | 'valley-credit' | 'opt-out-adjustment'; value: MlbCbtAmount }[];
  evidence: { statementId: string | null; paidReceiptIds: string[]; allocationIds: string[]; excludedValleyIds: string[] };
}
function rowId(eventId: string, season: number, kind: string) { return `mlb-cbt-option:v1:${encodeURIComponent(eventId)}:${season}:${kind}`; }
function actualOptOutDifference(v: MlbCbtValuation, d: MlbCbtOptionDecision, statement: MlbCbtActualStatement) {
  const a = v.agreement, baseYears = v.years.filter(year => year.kind === 'base-guaranteed');
  if (!statement || statement.basis !== 'actual' || !cbtId(statement.evidenceId) || statement.completeThrough !== true || statement.agreementId !== a.agreementId ||
      statement.playerId !== a.playerId || statement.clubId !== a.clubId || statement.from !== a.term.signedOn || !cbtDate(statement.through) || statement.through < d.decidedOn ||
      !Array.isArray(statement.payments) || !statement.payments.length || !Array.isArray(statement.allocations)) valuationError('complete actual opt-out statement required');
  const firstOptionYear = a.option!.salaries[0]!.season;
  const sameIdentity = (row: MlbCbtEvidenceIdentity) => row && cbtId(row.id) && row.agreementId === a.agreementId && row.playerId === a.playerId && row.clubId === a.clubId &&
    cbtYear(row.season) && row.season >= a.term.firstSeason && row.season < firstOptionYear;
  const paymentIds = new Set<string>(), allocationIds = new Set<string>();
  const paid = statement.payments.map(row => {
    if (!sameIdentity(row) || paymentIds.has(row.id) || !cbtDate(row.paidOn) || row.paidOn < statement.from || row.paidOn > statement.through ||
        !['base-salary', 'signing-bonus', 'earned-bonus'].includes(row.kind)) valuationError('actual payment identity/coverage');
    paymentIds.add(row.id); return cents(row.amount);
  });
  const included = statement.allocations.filter(row => {
    if (!sameIdentity(row) || allocationIds.has(row.id) || !cbtDate(row.assessedOn) || row.assessedOn < statement.from || row.assessedOn > statement.through ||
        !['base', 'earned-bonus', 'valley'].includes(row.kind)) valuationError('actual allocation identity/coverage');
    allocationIds.add(row.id);
    if (amountRational(row.value).n < 0n) valuationError('negative original allocation');
    return row.kind !== 'valley'; // E5(d)(i) explicitly excludes E5(d)(ii) Valley Charge.
  }).map(row => amountRational(row.value));
  for (const year of baseYears) {
    const base = statement.allocations.filter(row => row.season === year.season && row.kind === 'base');
    if (base.length !== 1 || compare(amountRational(base[0]!.value), amountRational(year.base)) !== 0) valuationError('missing/conflicting prior base allocation');
    const valley = statement.allocations.filter(row => row.season === year.season && row.kind === 'valley');
    const charge = amountRational(year.valleyCharge);
    if (charge.n !== 0n ? valley.length !== 1 || compare(amountRational(valley[0]!.value), amountRational(year.valleyCharge)) !== 0 : valley.length !== 0) valuationError('missing/conflicting prior valley allocation');
  }
  return { difference: subtract(sum(paid), sum(included)), evidence: { statementId: statement.evidenceId,
    paidReceiptIds: [...paymentIds].sort(), allocationIds: statement.allocations.filter(row => row.kind !== 'valley').map(row => row.id).sort(),
    excludedValleyIds: statement.allocations.filter(row => row.kind === 'valley').map(row => row.id).sort() } };
}
/** Pure deterministic proposal; runtime records each event ID once with its original facts.
 * Original option choice, cash, salary rights, taxes and ownership are outside this module. */
export function valueMlbCbtOptionDecision(snapshot: MlbCbtValuation, decision: MlbCbtOptionDecision, statement?: MlbCbtActualStatement): MlbCbtOptionEvaluation {
  const v = requireMlbCbtValuation(snapshot), a = v.agreement, o = a.option;
  if (!o || !decision || !cbtId(decision.eventId) || decision.agreementId !== a.agreementId || decision.optionId !== o.id ||
      !['exercise', 'decline'].includes(decision.choice) || !cbtDate(decision.decidedOn) || decision.decidedOn < a.term.signedOn) valuationError('option decision identity/date');
  if (v.basis !== 'actual') valuationError('projected valuation cannot settle an actual option event');
  const out: MlbCbtOptionEvaluation = { version: 1, ...structuredClone(decision), rows: [],
    evidence: { statementId: null, paidReceiptIds: [], allocationIds: [], excludedValleyIds: [] } };
  const row = (season: number, kind: MlbCbtOptionEvaluation['rows'][number]['kind'], value: MlbCbtAmount) => ({ id: rowId(decision.eventId, season, kind), clubId: a.clubId, season, kind, value });
  if (o.holder === 'club') {
    if (statement !== undefined) valuationError('club option does not consume a player opt-out statement');
    if (decision.choice === 'exercise') out.rows = o.salaries.map(salary => row(salary.season, 'club-option-base', cbtAmount(cents(salary.amount))));
    return out; // Explicit zero buyout: decline generates neither assessment nor cash.
  }
  if (decision.choice === 'exercise') {
    if (statement !== undefined) valuationError('exercise does not consume a decline statement');
    const credit = divide(amountRational(v.totalValleyCharge), rational(BigInt(o.salaries.length)));
    for (const salary of o.salaries) {
      const original = v.years.find(year => year.season === salary.season && year.kind === 'player-option');
      if (!original) valuationError('missing original player-option valuation');
      out.rows.push(row(salary.season, 'player-option-base', structuredClone(original.base)));
      if (credit.n !== 0n) out.rows.push(row(salary.season, 'valley-credit', cbtAmount(subtract(rational(0n), credit))));
    }
    return out;
  }
  const result = actualOptOutDifference(v, decision, statement!);
  const share = divide(result.difference, rational(BigInt(o.salaries.length)));
  out.evidence = result.evidence;
  out.rows = o.salaries.map(salary => row(salary.season, 'opt-out-adjustment', cbtAmount(share)));
  return out;
}
