/** One explicitly accepted contract, in native 1,000 USD. Legacy salary rows also retain
 * earlier contracts and must never be used to infer this term's duration or bonus. */
export interface ProfileContractTerm {
  schema: 1;
  signedOn: string;
  firstSeason: number;
  lastSeason: number;
  salaries: { season: number; amount: number }[];
  signingBonus: number;
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const amount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const season = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1000 && value <= 9999;
const validatedDates = new Set<string>();
function date(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (validatedDates.has(value)) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) return false;
  if (validatedDates.size < 16_384) validatedDates.add(value);
  return true;
}

function termProblem(value: unknown): string | null {
  if (!object(value) || value.schema !== 1) return 'Missing explicit profile contract term';
  if (!date(value.signedOn) || !season(value.firstSeason) || !season(value.lastSeason) || value.lastSeason < value.firstSeason || !amount(value.signingBonus)) return 'Invalid profile contract term dates or bonus';
  if (!Array.isArray(value.salaries) || value.salaries.length !== value.lastSeason - value.firstSeason + 1) return 'Incomplete profile contract term salary schedule';
  let total = value.signingBonus;
  for (let index = 0; index < value.salaries.length; index++) {
    const row: unknown = value.salaries[index];
    if (!object(row) || row.season !== value.firstSeason + index || !amount(row.amount)) return 'Invalid or duplicate profile contract term salary';
    total += row.amount;
  }
  if (!Number.isFinite(total)) return 'Overflowing profile contract term';
  return null;
}

/** Inputs must be the new agreement's rows, supplied by its signing/renewal operation. No
 * filtering of a legacy contract, signedIn arithmetic, or calendar-date inference happens here. */
export function createProfileContractTerm(input: {
  signedOn: string; salaries: readonly { season: number; amount: number }[]; signingBonus: number;
}): ProfileContractTerm {
  const term: ProfileContractTerm = { schema: 1, signedOn: input.signedOn,
    firstSeason: input.salaries[0]?.season ?? NaN, lastSeason: input.salaries.at(-1)?.season ?? NaN,
    salaries: input.salaries.map(row => ({ ...row })), signingBonus: input.signingBonus };
  const problem = termProblem(term);
  if (problem) throw new Error(problem);
  return term;
}

/** Save/runtime validation for the simplified service-contract profile only. Null contracts are
 * legal. A legacy metadata object without a term is not reconstructed or treated as zero. */
export function profileContractTermProblem(contract: unknown): string | null {
  if (contract === null) return null;
  if (!object(contract) || !object(contract.major)) return 'Missing explicit major/minor contract metadata';
  const terms = contract.major;
  if (!['major', 'minor'].includes(String(terms.kind)) || typeof terms.majorSalaryGuaranteed !== 'boolean' ||
    !amount(terms.minorAnnualMinimum) || !amount(terms.minorWeekly) || !['C1-T1-C2', 'negotiated', 'R1'].includes(String(terms.basis)) ||
    terms.kind === 'minor' && terms.majorSalaryGuaranteed) return 'Invalid major/minor contract metadata';
  const problem = termProblem(terms.term);
  if (problem) return problem;
  const term = terms.term as unknown as ProfileContractTerm;
  if (terms.signedOn !== term.signedOn) return 'Contract signature differs from its explicit term';
  if (!Array.isArray(contract.salaries)) return 'Missing contract salary history';
  for (const expected of term.salaries) {
    let found = false;
    for (const row of contract.salaries as unknown[]) {
      if (!object(row) || row.season !== expected.season) continue;
      if (row.amount !== expected.amount) return 'Contract salary history contradicts its explicit term';
      found = true;
    }
    if (!found) return 'Contract salary history contradicts its explicit term';
  }
  return null;
}

interface TermCertificate {
  major: Record<string, unknown>;
  term: ProfileContractTerm;
  kind: unknown; signedOn: unknown; guaranteed: unknown; minorAnnual: unknown; minorWeekly: unknown; basis: unknown;
  first: number; last: number; bonus: number;
  rows: { season: unknown; amount: unknown }[];
  history: { season: unknown; amount: unknown }[];
}
const termCertificates = new WeakMap<object, TermCertificate>();

/** Runtime objects remain mutable. Reuse validation only after comparing every scalar/row
 * it consumed, including duplicate legacy salary rows. Identity alone is never sufficient.
 * Loaded or renewed contracts are revalidated, and the save validator stays exhaustive. */
function certifiedTerm(contract: Record<string, unknown>, saved: TermCertificate): boolean {
  if (contract.major !== saved.major || saved.major.term !== saved.term) return false;
  const m = saved.major, t = saved.term;
  if (m.kind !== saved.kind || m.signedOn !== saved.signedOn || m.majorSalaryGuaranteed !== saved.guaranteed ||
      m.minorAnnualMinimum !== saved.minorAnnual || m.minorWeekly !== saved.minorWeekly || m.basis !== saved.basis ||
      t.schema !== 1 || t.signedOn !== saved.signedOn || t.firstSeason !== saved.first || t.lastSeason !== saved.last || t.signingBonus !== saved.bonus) return false;
  if (!Array.isArray(t.salaries) || t.salaries.length !== saved.rows.length ||
      !Array.isArray(contract.salaries) || contract.salaries.length !== saved.history.length) return false;
  for (let i = 0; i < saved.rows.length; i++) {
    const row = t.salaries[i];
    if (!object(row) || row.season !== saved.rows[i]!.season || row.amount !== saved.rows[i]!.amount) return false;
  }
  for (let i = 0; i < saved.history.length; i++) {
    const row = contract.salaries[i];
    if (!object(row) || row.season !== saved.history[i]!.season || row.amount !== saved.history[i]!.amount) return false;
  }
  return true;
}

export function requireProfileContractTerm(contract: unknown): ProfileContractTerm {
  const saved = object(contract) ? termCertificates.get(contract) : undefined;
  if (saved && certifiedTerm(contract as Record<string, unknown>, saved)) return saved.term;
  const problem = profileContractTermProblem(contract);
  if (problem) throw new Error(problem);
  if (!object(contract) || !object(contract.major)) throw new Error('A contract is required');
  const m = contract.major, term = m.term as unknown as ProfileContractTerm;
  // Non-current legacy rows are not evidence for this term. Remember their observed values
  // too, so a later edit into one of the term's seasons always triggers full validation.
  const history = (contract.salaries as { season?: unknown; amount?: unknown }[]).map(row => ({ season: row?.season, amount: row?.amount }));
  termCertificates.set(contract, { major: m, term, kind: m.kind, signedOn: m.signedOn, guaranteed: m.majorSalaryGuaranteed,
    minorAnnual: m.minorAnnualMinimum, minorWeekly: m.minorWeekly, basis: m.basis,
    first: term.firstSeason, last: term.lastSeason, bonus: term.signingBonus, rows: term.salaries.map(row => ({ ...row })), history });
  return term;
}

/** Undefined means outside a known term, not missing evidence. */
export function profileContractAnnual(contract: unknown, year: number): number | undefined {
  if (!season(year)) throw new Error('Invalid profile contract season');
  const term = requireProfileContractTerm(contract);
  return term.salaries[year - term.firstSeason]?.amount;
}

/** AAV is an assessment, not cash paid. Known years outside the agreement return zero;
 * absent/corrupt terms throw. Non-guaranteed and minor contracts use their separate valuation. */
export function profileGuaranteedContractAav(contract: unknown, year: number): number | undefined {
  if (!season(year)) throw new Error('Invalid AAV season');
  const term = requireProfileContractTerm(contract);
  const major = (contract as { major: { kind: string; majorSalaryGuaranteed: boolean } }).major;
  if (major.kind !== 'major' || !major.majorSalaryGuaranteed) return undefined;
  if (year < term.firstSeason || year > term.lastSeason) return 0;
  return (term.salaries.reduce((sum, row) => sum + row.amount, 0) + term.signingBonus) / term.salaries.length;
}
