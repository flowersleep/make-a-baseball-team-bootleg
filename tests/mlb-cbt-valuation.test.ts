import { expect, it } from 'vitest';
import { cbtAmount, cents, requireMlbCbtValuation, valueMlbCbtAgreement, type MlbCbtAgreement, type MlbCbtFirstSeason, type MlbCbtValuation } from '../src/league/profile-contract-valuation';
import { valueMlbCbtOptionDecision, type MlbCbtActualStatement, type MlbCbtOptionDecision } from '../src/league/profile-contract-option-valuation';

function agreement(holder?: 'club' | 'player', bonus = 6000): MlbCbtAgreement {
  return { basis: 'explicit-agreement', salaryKind: 'guaranteed-major', agreementId: 'agreement-1', playerId: 'player-1', clubId: 'club-1',
    term: { schema: 1, signedOn: '2026-11-10', firstSeason: 2027, lastSeason: 2028, salaries: [{ season: 2027, amount: 10000 }, { season: 2028, amount: 10000 }], signingBonus: bonus },
    ...(holder ? { option: { id: 'option-1', holder, salaries: [{ season: 2029, amount: 10000 }], buyout: 0 as const, buyoutBasis: 'shared-extra-no-buyout' as const } } : {}) };
}
const full: MlbCbtFirstSeason = { calendarId: 'season-calendar-2027', opening: '2027-03-26', closing: '2027-09-27', coverage: { kind: 'full-season' } };
function choice(v: MlbCbtValuation, decision: 'exercise' | 'decline'): MlbCbtOptionDecision {
  return { eventId: 'option-event', agreementId: v.agreement.agreementId, optionId: v.agreement.option!.id, decidedOn: '2028-11-10', choice: decision };
}
function statement(v: MlbCbtValuation, paid = 26000): MlbCbtActualStatement {
  const a = v.agreement, identity = { agreementId: a.agreementId, playerId: a.playerId, clubId: a.clubId };
  return { basis: 'actual', evidenceId: 'verified-complete-statement', ...identity, from: a.term.signedOn, through: '2028-12-02', completeThrough: true,
    payments: [...a.term.salaries.map(row => ({ ...identity, id: `cash-base-${row.season}`, season: row.season, paidOn: `${row.season}-10-01`, kind: 'base-salary' as const, amount: (paid - a.term.signingBonus) * row.amount / a.term.salaries.reduce((n,r)=>n+r.amount,0) })),
      ...(a.term.signingBonus ? [{ ...identity, id: 'bonus-receipt', season: 2027, paidOn: a.term.signedOn, kind: 'signing-bonus' as const, amount: a.term.signingBonus }] : [])],
    allocations: v.years.filter(y => y.kind === 'base-guaranteed').flatMap(y => [
      { ...identity, id: `base-${y.season}`, season: y.season, assessedOn: `${y.season}-12-02`, kind: 'base' as const, value: structuredClone(y.base) },
      ...(y.valleyCharge.amount ? [{ ...identity, id: `valley-${y.season}`, season: y.season, assessedOn: `${y.season}-12-02`, kind: 'valley' as const, value: structuredClone(y.valleyCharge) }] : []),
    ]) };
}
function freeze<T>(value: T): T { if (value && typeof value === 'object') { for (const item of Object.values(value)) freeze(item); Object.freeze(value); } return value; }
function immutableCall<T>(input: unknown, run: () => T): T { freeze(input); const before = JSON.stringify(input), result = run(); expect(JSON.stringify(input)).toBe(before); return result; }

it('uses only explicit term rows and bonus, preserves inputs, and roundtrips its exact valuation', () => {
  const a = agreement(); a.term.salaries[1]!.amount = 20000;
  const v = immutableCall({ a, full }, () => valueMlbCbtAgreement(a, full));
  expect(v.aav.amount).toBe(18000); expect(v.years.map(y => y.base.amount)).toEqual([18000, 18000]);
  expect(requireMlbCbtValuation(JSON.parse(JSON.stringify(v)))).toEqual(v);
  const corrupt = structuredClone(v); corrupt.aav.amount++;
  expect(() => requireMlbCbtValuation(corrupt)).toThrow(/contradicts/);
});

it('keeps club options outside initial AAV and values exercised seasons separately without the old bonus', () => {
  const a = agreement('club'); a.option!.salaries = [{ season: 2029, amount: 9000 }, { season: 2030, amount: 13000 }];
  const v = valueMlbCbtAgreement(a, full);
  expect(v.aav.amount).toBe(13000); expect(v.years.map(y => y.season)).toEqual([2027, 2028]);
  const decision = choice(v, 'exercise'); const result = immutableCall({ v, decision }, () => valueMlbCbtOptionDecision(v, decision));
  expect(result.rows.map(row => row.value.amount)).toEqual([9000, 13000]);
  expect(result.rows.every(row => row.kind === 'club-option-base')).toBe(true);
  expect(valueMlbCbtOptionDecision(v, choice(v, 'decline')).rows).toEqual([]);
});

it('includes a no-buyout player option at original signing and preserves its original AAV after exercise', () => {
  const v = valueMlbCbtAgreement(agreement('player'), full);
  expect(v.aav.amount).toBe(12000); expect(v.years.map(y => y.base.amount)).toEqual([12000, 12000, 12000]);
  expect(v.totalValleyCharge.amount).toBe(0);
  expect(valueMlbCbtOptionDecision(v, choice(v, 'exercise')).rows.map(row => row.value.amount)).toEqual([12000]);
});

it('uses paid days in both first-year numerator and denominator, preserving the fraction in later years', () => {
  const a = agreement(undefined, 0); a.term = { ...a.term, signedOn: '2027-06-27' }; a.term.salaries[0]!.amount = 12000; a.term.salaries[1]!.amount = 18000;
  const first: MlbCbtFirstSeason = { ...full, coverage: { kind: 'paid-days', basis: 'actual', paidBaseDays: 93, evidenceId: 'paid-days-93' } };
  const v = valueMlbCbtAgreement(a, first);
  expect(v.guaranteedYearWeight).toEqual({ numerator: '3', denominator: '2' });
  expect(v.aav.amount).toBe(16000); expect(v.years.map(y => y.base.amount)).toEqual([8000, 16000]);
  expect(requireMlbCbtValuation(JSON.parse(JSON.stringify(v))).years[1]!.base.amount).toBe(16000);
  expect(() => valueMlbCbtAgreement(a, full)).toThrow(/paid days/);
  expect(() => valueMlbCbtAgreement(a, { ...first, coverage: { ...first.coverage as Extract<MlbCbtFirstSeason['coverage'], {kind:'paid-days'}>, paidBaseDays: 172 } })).toThrow(/paid days/);
});

it('uses actual non-contiguous paid-day count instead of merely counting days after signing', () => {
  const a = agreement(undefined, 0); a.term = { ...a.term, signedOn: '2027-06-27' };
  const v = valueMlbCbtAgreement(a, { ...full, coverage: { kind: 'paid-days', basis: 'actual', paidBaseDays: 90, evidenceId: 'union-of-paid-intervals' } });
  expect(v.years[0]!.weight).toEqual({ numerator: 15, denominator: 31 });
  expect(v.aav.amount).toBe(10000); expect(v.years[0]!.base.amount).toBeCloseTo(10000 * 15 / 31);
});

it('does not substitute partial AAV for the single-season active-list formula', () => {
  const a = agreement(undefined, 0); a.term = { ...a.term, signedOn: '2027-06-27' }; a.term = { ...a.term, lastSeason: 2027, salaries: a.term.salaries.slice(0, 1) };
  expect(() => valueMlbCbtAgreement(a, { ...full, coverage: { kind: 'paid-days', basis: 'actual', paidBaseDays: 93, evidenceId: 'paid' } })).toThrow(/single-season/);
});

it('retains labelled projections but refuses to settle an actual option decision from them', () => {
  const a = agreement('club'); a.term = { ...a.term, signedOn: '2027-06-27' };
  const v = valueMlbCbtAgreement(a, { ...full, coverage: { kind: 'paid-days', basis: 'projection', paidBaseDays: 93, evidenceId: 'forecast-not-receipt' } });
  expect(v.basis).toBe('projection');
  expect(() => valueMlbCbtOptionDecision(v, choice(v, 'exercise'))).toThrow(/projected/);
});

it('calculates Valley Charge and the 75% fallback, then returns a separate exercise credit', () => {
  const a = agreement('player', 20000), v = valueMlbCbtAgreement(a, full);
  expect(v.aav.amount).toBeCloseTo(50000 / 3);
  expect(v.totalValleyCharge.amount).toBe(5000);
  expect(v.years.map(y => y.valleyCharge.amount)).toEqual([2500, 2500, 0]);
  const result = valueMlbCbtOptionDecision(v, choice(v, 'exercise'));
  expect(result.rows.map(r => r.kind)).toEqual(['player-option-base', 'valley-credit']);
  expect(result.rows[1]!.value.amount).toBe(-5000);
  expect(result.rows.reduce((n, r) => n + r.value.amount, 0)).toBeCloseTo(35000 / 3);
});

it('uses the 80% stated salary threshold when it exceeds the 75% fallback', () => {
  const a = agreement('player', 0); a.option!.salaries[0]!.amount = 6000;
  const v = valueMlbCbtAgreement(a, full);
  expect(v.totalValleyCharge.amount).toBe(2000);
  expect(v.years.slice(0,2).map(y => y.valleyCharge.amount)).toEqual([1000,1000]);
});

it('combines partial first-year AAV with the separate stated salary/attributed bonus Valley comparison', () => {
  const a = agreement('player', 20000); a.term = { ...a.term, signedOn: '2027-06-27' };
  const v = valueMlbCbtAgreement(a, { ...full, coverage: { kind: 'paid-days', basis: 'actual', paidBaseDays: 93, evidenceId: 'paid' } });
  // E2 is scoped to the AAV calculation; E5 compares stated annual salary plus attributed bonus.
  expect(v.aav.amount).toBe(18000);
  expect(v.years.map(y=>y.base.amount)).toEqual([9000,18000,18000]);
  expect(v.totalValleyCharge.amount).toBe(7500);
  expect(v.years.map(y=>y.valleyCharge.amount)).toEqual([2500,5000,0]);
});

it.each([{bonus:6000,option:10000,paid:26000,expected:2000},{bonus:0,option:20000,paid:20000,expected:-20000/3},{bonus:0,option:10000,paid:20000,expected:0}])('records signed opt-out adjustment $expected from actual paid $paid without changing cash', ({bonus,option,paid,expected}) => {
  const a=agreement('player',bonus);a.option!.salaries[0]!.amount=option;
  const v = valueMlbCbtAgreement(a, full), d=choice(v,'decline'), s=statement(v,paid);
  const out = immutableCall({v,d,s},()=>valueMlbCbtOptionDecision(v,d,s));
  expect(out.rows).toHaveLength(1); expect(out.rows[0]!.value.amount).toBeCloseTo(expected);
  expect(out.rows[0]!.kind).toBe('opt-out-adjustment');
  expect(out.evidence.paidReceiptIds).toEqual(bonus ? ['bonus-receipt','cash-base-2027','cash-base-2028'] : ['cash-base-2027','cash-base-2028']);
  expect(valueMlbCbtOptionDecision(JSON.parse(JSON.stringify(v)),d,JSON.parse(JSON.stringify(s)))).toEqual(out);
});

it('allocates a multi-year opt-out difference equally and excludes previously assessed Valley Charge', () => {
  const a=agreement('player',20000);a.option!.salaries=[{season:2029,amount:6000},{season:2030,amount:6000}];
  const v=valueMlbCbtAgreement(a,full), s=statement(v,40000);
  expect(v.totalValleyCharge.amount).toBe(18000);
  const result=valueMlbCbtOptionDecision(v,choice(v,'decline'),s);
  expect(result.rows.map(r=>r.value.amount)).toEqual([7000,7000]); // paid40k - initial base13k*2; Valley18k is explicitly excluded.
  expect(result.evidence.excludedValleyIds).toEqual(['valley-2027','valley-2028']);
});

it('requires actual complete contract-specific statements and rejects missing, forged or duplicate allocation facts', () => {
  const v=valueMlbCbtAgreement(agreement('player'),full), d=choice(v,'decline'), original=statement(v);
  for (const mutate of [
    (s:any)=>{s.basis='F-est';},(s:any)=>{s.completeThrough=false;},(s:any)=>{s.clubId='other';},
    (s:any)=>{s.allocations.pop();},(s:any)=>{s.allocations[0].value=cbtAmount(cents(1));},
    (s:any)=>{s.payments.push({...s.payments[0]});},(s:any)=>{s.payments[0].agreementId='other';},
    (s:any)=>{s.payments[0].paidOn='2029-01-01';},(s:any)=>{s.allocations[0].clubId='other';},
  ]) {const s=structuredClone(original);mutate(s);immutableCall(s,()=>expect(()=>valueMlbCbtOptionDecision(v,d,s)).toThrow());}
  expect(()=>valueMlbCbtOptionDecision(v,d)).toThrow(/actual/);
});

it('rejects unknown buyout, unsupported components, invalid or mixed original years and sub-cent inputs', () => {
  for(const mutate of [
    (a:any)=>{a.option.buyout=1;},(a:any)=>{delete a.option.buyout;},(a:any)=>{a.option.holder='mutual';},
    (a:any)=>{a.salaryKind='split-major';},(a:any)=>{a.deferred=100;},(a:any)=>{a.term.salaries[1].season=2030;},
    (a:any)=>{a.term.salaries[0].amount=0.000001;},(a:any)=>{a.option.salaries[0].season=2028;},
  ]) {const a=agreement('player');mutate(a);immutableCall(a,()=>expect(()=>valueMlbCbtAgreement(a,full)).toThrow());}
});

it('does not mistake a later option salary term for the original valuation snapshot', () => {
  const v=valueMlbCbtAgreement(agreement('player'),full), changed=structuredClone(v);
  changed.agreement.term={schema:1,signedOn:'2028-11-10',firstSeason:2029,lastSeason:2029,salaries:[{season:2029,amount:10000}],signingBonus:0};
  expect(()=>valueMlbCbtOptionDecision(changed,choice(v,'exercise'))).toThrow();
});


it('does not reuse the first-year E2 salary discount in the separate E5 minimum-rate comparison', () => {
  const a=agreement('player',0);a.term={...a.term,signedOn:'2027-06-27'};a.option!.salaries[0]!.amount=6000;
  const v=valueMlbCbtAgreement(a,{...full,coverage:{kind:'paid-days',basis:'actual',paidBaseDays:93,evidenceId:'paid-93'}});
  // Primary-text inference: E2 qualifies its Base Salary discount as for AAV; E5 separately names Base Salary.
  // 80% * stated10k =8k exceeds75% * no-option10k=7.5k. The deficit is2k, not1.5k.
  expect(v.totalValleyCharge.amount).toBe(2000);
  expect(v.years[0]!.valleyCharge.exactCents).toEqual({numerator:'200000000',denominator:'3'});
});


it('accepts equivalent JSON object-key orders without relaxing exact money or fact validation', () => {
  const reorder=(value:unknown):unknown=>Array.isArray(value)?value.map(reorder):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).reverse().map(([k,v])=>[k,reorder(v)])):value;
  const v=valueMlbCbtAgreement(agreement('player'),full), d=choice(v,'decline'), s=statement(v);
  const expected=valueMlbCbtOptionDecision(v,d,s);
  expect(valueMlbCbtOptionDecision(reorder(v) as MlbCbtValuation,d,reorder(s) as MlbCbtActualStatement)).toEqual(expected);
});


it.each([1e-13, (2 ** 50 + 0.5) / 100_000, (2 ** 51 + 0.5) / 100_000])('rejects fractional-cent input %s without magnitude-dependent tolerance', amount => {
  // Each value is a representable native amount that differs from its rounded cent representation.
  expect(Math.round(amount * 100_000) / 100_000).not.toBe(amount);
  expect(() => cents(amount)).toThrow(/exact cents/);
  const a = agreement('player'); a.term.salaries[0]!.amount = amount;
  immutableCall(a, () => expect(() => valueMlbCbtAgreement(a, full)).toThrow(/exact cents/));
});

it('accepts exact-cent roundtrips including binary-float products and the safe-integer ceiling', () => {
  for (const amount of [0, 0.00001, 0.29, Number.MAX_SAFE_INTEGER / 100_000]) {
    expect(cents(amount)).toEqual({ n: BigInt(Math.round(amount * 100_000)), d: 1n });
    expect(cbtAmount(cents(amount)).amount).toBe(amount);
  }
  expect(() => cents((Number.MAX_SAFE_INTEGER + 1) / 100_000)).toThrow(/exact cents/);
});
