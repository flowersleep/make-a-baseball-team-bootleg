import type { ProfileContractTerm } from './profile-contract-term';

/** Native 1,000 USD. Inputs represent explicit new-agreement facts, never inferred salary history. */
export interface MlbCbtAgreement {
  basis: 'explicit-agreement'; salaryKind: 'guaranteed-major'; agreementId: string; playerId: string; clubId: string;
  term: Readonly<ProfileContractTerm>;
  option?: { id: string; holder: 'club' | 'player'; salaries: readonly { season: number; amount: number }[];
    buyout: 0; buyoutBasis: 'shared-extra-no-buyout' };
}
export interface MlbCbtFirstSeason {
  calendarId: string; opening: string; closing: string;
  /** Only late-signed agreements use this fraction. Unpaid interruptions need actual paid-day evidence. */
  coverage: { kind: 'full-season' } | { kind: 'paid-days'; basis: 'actual' | 'projection'; paidBaseDays: number; evidenceId: string };
}
export interface MlbCbtAmount {
  amount: number;
  /** Exact rational cents, JSON-safe. Monetary rounding belongs to the final assessment boundary. */
  exactCents: { numerator: string; denominator: string };
}
export interface MlbCbtYearValue {
  season: number; weight: { numerator: number; denominator: number }; kind: 'base-guaranteed' | 'player-option';
  base: MlbCbtAmount; valleyCharge: MlbCbtAmount;
}
export interface MlbCbtValuation {
  version: 1; formula: 'CBA-2022-2026-XXIII-E2-E3-E5'; agreement: MlbCbtAgreement; firstSeason: MlbCbtFirstSeason;
  basis: 'actual' | 'projection'; aav: MlbCbtAmount; guaranteedYearWeight: { numerator: string; denominator: string };
  years: MlbCbtYearValue[]; totalValleyCharge: MlbCbtAmount;
}
export interface CbtRational { n: bigint; d: bigint }
const gcd = (a: bigint, b: bigint): bigint => b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b);
export const rational = (n: bigint, d = 1n): CbtRational => {
  if (d <= 0n) valuationError('invalid rational denominator');
  const common = gcd(n, d) || 1n; return { n: n / common, d: d / common };
};
export const add = (a: CbtRational, b: CbtRational) => rational(a.n * b.d + b.n * a.d, a.d * b.d);
export const subtract = (a: CbtRational, b: CbtRational) => rational(a.n * b.d - b.n * a.d, a.d * b.d);
export const multiply = (a: CbtRational, b: CbtRational) => rational(a.n * b.n, a.d * b.d);
export const divide = (a: CbtRational, b: CbtRational) => { if (b.n <= 0n) valuationError('invalid divisor'); return rational(a.n * b.d, a.d * b.n); };
export const compare = (a: CbtRational, b: CbtRational) => a.n * b.d < b.n * a.d ? -1 : a.n * b.d > b.n * a.d ? 1 : 0;
export const sum = (values: readonly CbtRational[]) => values.reduce(add, rational(0n));
export function valuationError(detail: string): never { throw new Error(`Invalid MLB CBT valuation: ${detail}`); }
export const cbtId = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
export const cbtYear = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 1000 && (value as number) <= 9999;
export const cbtDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && cbtYear(Number(value.slice(0, 4))) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export function cents(amount: number): CbtRational {
  const rounded = Math.round(amount * 100_000);
  // Multiplication may round a valid binary-float cent amount (e.g. 0.29), but
  // accepting any epsilon would also admit actual fractional cents at small or large magnitudes.
  if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(rounded) || rounded / 100_000 !== amount) valuationError('money must be nonnegative exact cents in native USD');
  return rational(BigInt(rounded));
}
export function cbtAmount(value: CbtRational): MlbCbtAmount {
  return { amount: Number(value.n) / Number(value.d) / 100_000, exactCents: { numerator: value.n.toString(), denominator: value.d.toString() } };
}
export function amountRational(value: MlbCbtAmount): CbtRational {
  if (!value || !Number.isFinite(value.amount) || !value.exactCents || !/^-?\d+$/.test(value.exactCents.numerator) || !/^[1-9]\d*$/.test(value.exactCents.denominator)) valuationError('rational amount evidence');
  const exact = rational(BigInt(value.exactCents.numerator), BigInt(value.exactCents.denominator));
  if (cbtAmount(exact).amount !== value.amount) valuationError('amount contradicts exact cents');
  return exact;
}
function checkRows(rows: readonly { season: number; amount: number }[], first?: number): void {
  if (!Array.isArray(rows) || !rows.length) valuationError('salary rows');
  rows.forEach((row, i) => { if (!row || !cbtYear(row.season) || row.season !== (first ?? rows[0]!.season) + i) valuationError('salary years'); cents(row.amount); });
}
export function copyCbtAgreement(input: MlbCbtAgreement): MlbCbtAgreement {
  if (!input || input.basis !== 'explicit-agreement' || input.salaryKind !== 'guaranteed-major' || ![input.agreementId, input.playerId, input.clubId].every(cbtId) || !object(input.term)) valuationError('explicit agreement required');
  // Fail closed on unsupported contractual components, rather than silently dropping them.
  if (Object.keys(input).some(key => !['basis', 'salaryKind', 'agreementId', 'playerId', 'clubId', 'term', 'option'].includes(key))) valuationError('unsupported agreement component');
  const t = input.term;
  if (t.schema !== 1 || !cbtDate(t.signedOn) || !cbtYear(t.firstSeason) || !cbtYear(t.lastSeason)) valuationError('explicit term');
  if (Object.keys(t).some(key => !['schema', 'signedOn', 'firstSeason', 'lastSeason', 'salaries', 'signingBonus'].includes(key))) valuationError('unsupported term component');
  checkRows(t.salaries, t.firstSeason);
  if (t.salaries.at(-1)!.season !== t.lastSeason || Number(t.signedOn.slice(0, 4)) > t.firstSeason) valuationError('term boundaries');
  cents(t.signingBonus);
  if (input.option) {
    const o = input.option;
    if (!cbtId(o.id) || !['club', 'player'].includes(o.holder) || o.buyout !== 0 || o.buyoutBasis !== 'shared-extra-no-buyout') valuationError('unsupported or unknown option');
    if (Object.keys(o).some(key => !['id', 'holder', 'salaries', 'buyout', 'buyoutBasis'].includes(key))) valuationError('unsupported option component');
    checkRows(o.salaries, t.lastSeason + 1);
  }
  return structuredClone(input);
}
/** CBA E2/E3. An explicit late-season paid-day numerator is preserved for every later evaluation.
 * E5(a)(ii): the existing no-buyout player option is part of the original valuation, not cash salary. */
export function valueMlbCbtAgreement(input: MlbCbtAgreement, first: MlbCbtFirstSeason): MlbCbtValuation {
  const agreement = copyCbtAgreement(input), t = agreement.term;
  if (!first || !cbtId(first.calendarId) || !cbtDate(first.opening) || !cbtDate(first.closing) || first.opening > first.closing ||
      Number(first.opening.slice(0, 4)) !== t.firstSeason || Number(first.closing.slice(0, 4)) !== t.firstSeason || t.signedOn > first.closing) valuationError('first-season calendar');
  const seasonDays = Math.round((Date.parse(first.closing) - Date.parse(first.opening)) / 86_400_000) + 1;
  const late = t.signedOn > first.opening;
  let firstWeight = rational(1n), basis: 'actual' | 'projection' = 'actual';
  if (late) {
    if (t.salaries.length === 1 && !agreement.option) valuationError('late single-season contract requires separate C2(c) active-list evidence');
    const c = first.coverage, maximum = Math.round((Date.parse(first.closing) - Date.parse(t.signedOn)) / 86_400_000) + 1;
    if (!c || c.kind !== 'paid-days' || !['actual', 'projection'].includes(c.basis) || !cbtId(c.evidenceId) || !Number.isSafeInteger(c.paidBaseDays) || c.paidBaseDays <= 0 || c.paidBaseDays > maximum) valuationError('late contract requires actual or labelled projected paid days');
    firstWeight = rational(BigInt(c.paidBaseDays), BigInt(seasonDays)); basis = c.basis;
  } else if (first.coverage?.kind !== 'full-season') valuationError('full first year must not be replaced with service or suspension days');
  const playerOption = agreement.option?.holder === 'player' ? agreement.option : undefined;
  const rows = [...t.salaries, ...(playerOption?.salaries ?? [])];
  const weights = rows.map((_, i) => i === 0 ? firstWeight : rational(1n)), totalWeight = sum(weights);
  const weightedBase = sum(rows.map((row, i) => multiply(cents(row.amount), weights[i]!)));
  const bonus = cents(t.signingBonus), aav = divide(add(weightedBase, bonus), totalWeight);
  const values: MlbCbtYearValue[] = rows.map((row, i) => ({ season: row.season, kind: i < t.salaries.length ? 'base-guaranteed' : 'player-option',
    weight: { numerator: Number(weights[i]!.n), denominator: Number(weights[i]!.d) }, base: cbtAmount(multiply(aav, weights[i]!)), valleyCharge: cbtAmount(rational(0n)) }));
  let totalValley = rational(0n);
  if (playerOption) {
    // E5(d)(ii) uses the contractual Base Salary and bonus attributed to each preceding year.
    // The first-year salary discount in E2 is explicitly for the AAV calculation; it does not
    // rewrite that contractual annual rate used by this distinct option-value comparison.
    const beforeWeights = weights.slice(0, t.salaries.length), beforeWeight = sum(beforeWeights);
    const precedingValues = t.salaries.map((row, i) => add(cents(row.amount), multiply(bonus, divide(beforeWeights[i]!, totalWeight))));
    const smallest = precedingValues.reduce((a, b) => compare(a, b) <= 0 ? a : b);
    let threshold = multiply(smallest, rational(4n, 5n));
    const noOptionAav = divide(add(sum(t.salaries.map((row, i) => multiply(cents(row.amount), beforeWeights[i]!))), bonus), beforeWeight);
    const fallback = multiply(noOptionAav, rational(3n, 4n));
    if (compare(threshold, fallback) < 0) threshold = fallback;
    totalValley = sum(playerOption.salaries.map(row => { const gap = subtract(threshold, cents(row.amount)); return gap.n > 0n ? gap : rational(0n); }));
    for (let i = 0; i < t.salaries.length; i++) values[i]!.valleyCharge = cbtAmount(multiply(totalValley, divide(beforeWeights[i]!, beforeWeight)));
  }
  return { version: 1, formula: 'CBA-2022-2026-XXIII-E2-E3-E5', agreement, firstSeason: structuredClone(first), basis,
    aav: cbtAmount(aav), guaranteedYearWeight: { numerator: totalWeight.n.toString(), denominator: totalWeight.d.toString() }, years: values, totalValleyCharge: cbtAmount(totalValley) };
}
/** A current salary term cannot substitute for a persisted original valuation snapshot. */
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical) : object(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
export function requireMlbCbtValuation(value: MlbCbtValuation): MlbCbtValuation {
  if (!value || value.version !== 1 || value.formula !== 'CBA-2022-2026-XXIII-E2-E3-E5') valuationError('valuation snapshot');
  const expected = valueMlbCbtAgreement(value.agreement, value.firstSeason);
  if (JSON.stringify(canonical(expected)) !== JSON.stringify(canonical(value))) valuationError('valuation contradicts original agreement facts');
  return value;
}
