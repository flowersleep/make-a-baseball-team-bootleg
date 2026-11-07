import type { MlbDraftEntitlementsRequest, MlbEntitledDraftPick, MlbOrdinaryFirstRoundForfeitInput, MlbUnsignedCompensationInput } from '../rules/profiles/mlb-draft-entitlements';
import type { MlbFinalDraftPoolAssessment } from '../rules/profiles/mlb-draft-pool';

export type MlbLedgerOrdinaryPlan = Omit<MlbDraftEntitlementsRequest, 'compensations' | 'forfeitures'>;
export interface MlbLedgerPlanRequest extends MlbLedgerOrdinaryPlan {
  basis: 'live' | 'history-only';
  policyVersion: string;
  registeredOn: string;
  /** Caller verifies the real history mode. Missing live evidence is not treated as history-only. */
  priorYearBasis: 'history-only' | 'live';
}

/** Persisted reference to an existing cash-book debit; never a payment instruction.
 * A runtime cash adapter must verify this against its authoritative immutable receipt first. */
export interface MlbDraftCashReceiptReference {
  cashBookId: string;
  cashReceiptId: string;
  cashRevision: string;
  purpose: 'draft-signing-bonus' | 'draft-overage-fee';
  sourceId: string;
  draftYear: number;
  teamId: string;
  paidOn: string;
  calendarYear: number;
  amountCents: number;
}
declare const cashReceiptVerified: unique symbol;
/** No constructor is exported here. Only the future cash adapter may certify this type after lookup.
 * The marker is compile-time only; saved refs must be reverified, not cast as trusted on load. */
export type VerifiedMlbDraftPayment = Readonly<MlbDraftCashReceiptReference> & { readonly [cashReceiptVerified]: true };

export interface MlbLedgerSigning {
  signingReceiptId: string;
  payrollPlanId: string;
  signedOn: string;
  paidBonusUSD: number;
  payment: MlbDraftCashReceiptReference;
}
export interface MlbLedgerSelection {
  playerId: string;
  selectedOn: string;
  expiresOn: string;
}
export type MlbLedgerOutcome =
  | { status: 'scheduled' }
  | { status: 'passed'; resolvedOn: string }
  | ({ status: 'selected' } & MlbLedgerSelection)
  | ({ status: 'signed'; signing: MlbLedgerSigning } & MlbLedgerSelection)
  | ({ status: 'expired'; resolvedOn: string } & MlbLedgerSelection);
export interface MlbLedgerPick extends MlbEntitledDraftPick {
  draftYear: number;
  scheduledOn: string;
  slotUSD: number;
  outcome: MlbLedgerOutcome;
}
export interface MlbLedgerAssessment {
  id: string;
  draftYear: number;
  teamId: string;
  policyVersion: string;
  assessedOn: string;
  /** Final selected source and receipt identities are retained independently of current players. */
  sources: { pickId: string; status: 'signed' | 'passed' | 'expired'; signingReceiptId?: string }[];
  result: MlbFinalDraftPoolAssessment;
  payment: MlbDraftCashReceiptReference | null;
}
export interface MlbLedgerYear {
  basis: 'live';
  year: number;
  planId: string;
  request: MlbLedgerPlanRequest;
  order: string[];
  picks: Record<string, MlbLedgerPick>;
  consumedCompensationIds: string[];
  consumedForfeitureIds: string[];
  assessments: Record<string, MlbLedgerAssessment>;
}
export type MlbLedgerCompensation = MlbUnsignedCompensationInput & { consumedByPlan?: string };
export type MlbLedgerForfeiture = MlbOrdinaryFirstRoundForfeitInput & { consumedByPlan?: string };
export interface MlbDraftLedger {
  version: 1;
  years: Record<string, MlbLedgerYear>;
  compensations: Record<string, MlbLedgerCompensation>;
  forfeitures: Record<string, MlbLedgerForfeiture>;
}
