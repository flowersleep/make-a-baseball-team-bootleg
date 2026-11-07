import type { LeagueState } from './state';
import { profileAnnualCbtProblem } from './profile-annual-cbt';
import { profileMlbReleaseBookProblem } from './profile-mlb-release';
import type { LeagueProfile } from '../rules/profile';
import type { ProfileFinanceEstimateBook } from './profile-finance-estimates';
import { assessProfileCbt, settleProfileF1 } from './profile-major-finance';
import { profileCashRuntimeProblem } from './profile-cash-runtime-validation';
import { profileDraftCashProblem } from './profile-mlb-draft-cash';
import type { MlbDraftLedger } from './profile-mlb-draft-ledger-types';
import { profileInternationalCashProblem, type ProfileMlbInternational } from './profile-mlb-international';

const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const nonnegative = (x: unknown): x is number => finite(x) && x >= 0;
const strings = (x: unknown): x is string[] => Array.isArray(x) && x.every(value => typeof value === 'string' && value.length > 0) && new Set(x).size === x.length;
const money = (value: number) => Math.round(value * 1_000) / 1_000;
const sameFields = (saved: unknown, expected: unknown): boolean => {
  if (!object(expected)) return saved === expected;
  return object(saved) && Object.keys(expected).every(key => sameFields(saved[key], expected[key]));
};

/** Mirrors the existing history.ts 2015 start / twenty game-less years. No historical years are added. */
export function profileFastFinanceBounds(era: number) {
  if (!Number.isSafeInteger(era)) throw new Error('Invalid history era');
  return { firstYear: 1995 + era, lastFastYear: 2014 + era, lastSimulatedYear: 2025 + era };
}

export interface ProfileFinanceValidationContext {
  profile: LeagueProfile;
  firstYear: number;
  lastFastYear: number;
  latestYear: number;
  clubIds: readonly string[];
  /** Save/runtime replay requires every annual estimate to have its B-pay closure. Pure preparation does not. */
  requireClosures: boolean;
  /** Optional archived-player evidence; supplied at the save boundary, never replaced by current contracts. */
  players?: unknown;
}

/** A genuinely untouched bootstrap, not a populated or emptied later state. This never creates opening cash. */
export function isProfileFinancePristineStart(raw: unknown, firstYear: number, lastFastYear: number, clubIds: readonly string[]): boolean {
  if (!object(raw)) return false;
  const keys = new Set(['sim','seed','league','leagueVersion','era','year','phase','teams','players','rosters','schedule','next','scores','lines','arms','rotation','injuries','away','countedThrough','postseason','history','international','user','pending','offseason','futures','profileHistory']);
  if (Object.keys(raw).some(key => !keys.has(key)) || raw.year !== firstYear || raw.phase !== 'offseason' || raw.next !== 0 || raw.user !== null || raw.pending !== null || raw.offseason !== null || raw.futures !== null || raw.countedThrough !== null) return false;
  if (raw.profileHistory !== undefined && (!object(raw.profileHistory) || raw.profileHistory.kind !== 'fast' || raw.profileHistory.throughYear !== lastFastYear || Object.keys(raw.profileHistory).some(key => !['kind','throughYear'].includes(key)))) return false;
  for (const key of ['players','lines','arms','rotation','injuries','away']) if (!object(raw[key]) || Object.keys(raw[key]).length) return false;
  for (const key of ['schedule','scores','postseason','history','international']) if (!Array.isArray(raw[key]) || raw[key].length) return false;
  if (!Array.isArray(raw.teams) || raw.teams.length !== clubIds.length || !object(raw.rosters) || Object.keys(raw.rosters).length !== clubIds.length) return false;
  const ids = raw.teams.map(team => object(team) ? team.id : undefined);
  if (!strings(ids) || ids.some(id => !clubIds.includes(id))) return false;
  return ids.every(id => {
    const roster = (raw.rosters as Record<string, unknown>)[id];
    return object(roster) && Object.keys(roster).length === 3 && ['active','futures','third'].every(key => Array.isArray(roster[key]) && !roster[key].length);
  });
}

/** Full evidence validation independent of active era, current contract rows, or fast-history execution.
 * It checks recorded arithmetic and closure receipts; it never reconstructs missing history. */
export function profileFinanceBookProblem(raw: unknown, c: ProfileFinanceValidationContext): string | null {
  try {
    const initial = c.profile.founding?.budgetPlans?.standard, tax = c.profile.competitiveBalanceTax, economy = c.profile.economy;
    if (!initial || !tax || !economy?.major || !c.profile.serviceArbitration || !strings([...c.clubIds]) || ![30,32].includes(c.clubIds.length) ||
      ![c.firstYear,c.lastFastYear,c.latestYear].every(Number.isSafeInteger) || c.firstYear > c.lastFastYear || c.latestYear < c.firstYear || c.latestYear > c.lastFastYear) return 'Invalid F-est validation context';
    if (!object(raw) || raw.schema !== 1 || raw.basis !== 'F-est' || !object(raw.origin)) return 'Missing supported F-est schema or origin';
    const origin = raw.origin;
    if (origin.year !== c.firstYear || origin.lastFastYear !== c.lastFastYear || origin.source !== 'approved-standard-operating-plan' || origin.plan !== 'standard' || origin.openingCash !== initial.fund || !strings(origin.clubIds) || origin.clubIds.length !== c.clubIds.length || origin.clubIds.some(id => !c.clubIds.includes(id))) return 'F-est origin differs from the recorded bootstrap';
    if (!object(raw.clubs) || Object.keys(raw.clubs).length !== c.clubIds.length || Object.keys(raw.clubs).some(id => !c.clubIds.includes(id)) || !Array.isArray(raw.seasons)) return 'Incomplete F-est clubs or annual rows';
    const rows = raw.seasons;
    if (rows.some(row => !object(row) || !Number.isSafeInteger(row.year))) return 'Invalid F-est annual year';
    const years = [...new Set(rows.map(row => (row as Record<string, unknown>).year as number))].sort((a,b) => a-b);
    if (years.some((year,index) => year !== c.firstYear + index || year > c.latestYear)) return 'F-est annual years are missing or out of order';
    const balances = new Map(c.clubIds.map(id => [id, { cash: initial.fund, overages: 0 }]));
    for (const year of years) {
      const annual = rows.filter(row => (row as Record<string, unknown>).year === year) as Record<string, unknown>[];
      const ids = annual.map(row => row.clubId);
      if (annual.length !== c.clubIds.length || !strings(ids) || ids.some(id => !balances.has(id))) return 'Partial or duplicate F-est annual clubs';
      for (const row of annual) {
        const id = row.clubId as string, prior = balances.get(id)!, cbt = row.cbt;
        if (row.basis !== 'F-est' || row.phase !== 'major' || !['annual-contract-projection','initial-minor-contract-projection'].includes(String(row.projection)) || row.projection === 'initial-minor-contract-projection' && year !== c.firstYear ||
          !finite(row.openingCash) || !finite(row.closingCash) || !finite(row.net) || row.openingCash !== prior.cash || row.closingCash !== money(row.openingCash + row.net) || !object(cbt) || !object(row.expenses) || !object(row.minorBudget) || !object(row.revenue)) return 'Invalid F-est annual balance or projection';
        if (!nonnegative(cbt.contractAav) || !strings(cbt.evidenceIds)) return 'Invalid recorded CBT aggregate';
        // Recompute arithmetic from the saved aggregate, not from today's changed player contracts.
        const expectedCbt = assessProfileCbt(tax, year, id, c.clubIds.length,
          [{ id:'recorded-aggregate', playerId:'recorded-aggregate', clubId:id, year, amount:cbt.contractAav, basis:'contract-aav', evidenceId:'recorded-aggregate' }], prior.overages);
        const { evidenceIds: _aggregateEvidence, ...arithmetic } = expectedCbt;
        if (!sameFields(cbt, arithmetic)) return 'Saved CBT arithmetic differs from its aggregate';
        const expected = settleProfileF1({year,clubId:id,plan:'standard',basis:'F-est',phase:'major',homeGames:c.profile.rules.league.gamesPerClub/2,
          attendance:c.profile.rules.league.gamesPerClub/2*economy.major.baselineAttendance,
          majorPayroll:row.expenses.players as number,minorPayroll:row.minorBudget.payroll as number,bonuses:row.expenses.bonuses as number,construction:row.expenses.construction as number,
          cbt:expectedCbt,postseasonNet:row.revenue.postseason as number,transfersIn:row.revenue.transfers as number,transfersOut:row.expenses.transfers as number});
        if (!sameFields(row,expected)) return 'Saved F-est account totals differ from the recorded inputs';
        balances.set(id,{cash:row.closingCash,overages:expectedCbt.consecutiveOverages});
      }
    }
    for (const id of c.clubIds) {
      const saved = raw.clubs[id], expected = balances.get(id)!;
      if (!object(saved) || saved.openingCash !== initial.fund || saved.cash !== expected.cash || saved.consecutiveOverages !== expected.overages) return 'Saved F-est cash differs from its annual evidence';
    }
    const closures = raw.fastClosures ?? [];
    if (!Array.isArray(closures) || closures.some(row => !object(row)) || new Set(closures.map(row => row.year)).size !== closures.length || c.requireClosures && closures.length !== years.length) return 'Missing or duplicate F-est/B-pay closures';
    const expectedPayments = new Map<string,number>();
    for (const closure of closures as Record<string,unknown>[]) {
      if (!years.includes(closure.year as number) || !Number.isSafeInteger(closure.receiptCount) || (closure.receiptCount as number) < 1 || !Array.isArray(closure.receipts) || closure.receipts.length !== closure.receiptCount ||
        !strings(closure.receipts.map(row => object(row) ? row.id : undefined)) || rows.some(row => row.year === closure.year && row.projection !== closure.projection)) return 'Invalid F-est/B-pay closure membership';
      for (const receipt of closure.receipts) {
        if (!object(receipt) || !nonnegative(receipt.basePaid) || receipt.basis !== 'conservative-bootstrap') return 'Invalid B-pay snapshot receipt';
        expectedPayments.set(`${closure.year}\0${receipt.id}`,receipt.basePaid);
      }
    }
    if (c.players !== undefined) {
      if (!object(c.players)) return 'Missing archived players for B-pay evidence';
      const seen = new Set<string>();
      for (const [id,player] of Object.entries(c.players)) {
        if (!object(player) || !object(player.service)) return 'Malformed archived player';
        const ledger = player.service.majorContractService;
        if (ledger === undefined) continue;
        if (!object(ledger) || !Array.isArray(ledger.salaryPayments)) return 'Malformed archived pay ledger';
        for (const payment of ledger.salaryPayments) {
          if (!object(payment) || !Number.isSafeInteger(payment.season)) return 'Malformed archived pay receipt';
          if ((payment.season as number) < c.firstYear || (payment.season as number) > c.latestYear) continue;
          const key = `${payment.season}\0${id}`, amount = expectedPayments.get(key);
          if (amount === undefined || seen.has(key) || payment.basis !== 'conservative-bootstrap' || payment.basePaid !== amount) return 'Archived B-pay differs from the saved closure';
          seen.add(key);
        }
      }
      // leaveLeague legitimately prunes minor-only players. The immutable closure remains their
      // closed estimate evidence; do not resurrect a player or invent an actual payment.
      const expectedExisting = [...expectedPayments.keys()].filter(key => Object.hasOwn(c.players as object,key.slice(key.indexOf('\0')+1))).length;
      if (seen.size !== expectedExisting) return 'Saved closure has missing surviving-player B-pay evidence';
    }
    return null;
  } catch { return 'Malformed F-est saved evidence'; }
}

/** Current-profile save gate. An optional missing book cannot stand for twenty unknown years. */
export function profileSavedFinanceProblem(raw: unknown, profile: LeagueProfile): string | null {
  if (!object(raw) || !Number.isSafeInteger(raw.year) || raw.era !== undefined && !Number.isSafeInteger(raw.era)) return 'Invalid saved history timeline';
  const bounds = profileFastFinanceBounds((raw.era ?? 0) as number), ids = Object.keys(profile.founding?.baseLeagues ?? {});
  if (raw.profileFinanceEstimates === undefined) return isProfileFinancePristineStart(raw,bounds.firstYear,bounds.lastFastYear,ids) ? null : 'Missing F-est history; opening cash cannot be reconstructed';
  if ((raw.year as number) < bounds.firstYear) return 'Saved state precedes F-est origin';
  const h = raw.profileHistory;
  if (h !== undefined && (!object(h) || !['fast','simulated'].includes(String(h.kind)))) return 'Invalid saved history mode';
  const fast = object(h) && h.kind === 'fast';
  if (fast && (h.throughYear !== bounds.lastFastYear || (raw.year as number) > bounds.lastFastYear)) return 'Invalid fast-history checkpoint';
  if (!fast && ((raw.year as number) <= bounds.lastFastYear || object(h) && h.throughYear !== bounds.lastSimulatedYear)) return 'Incomplete transition to recorded history';
  const latestYear = Math.min(raw.year as number,bounds.lastFastYear);
  const problem = profileFinanceBookProblem(raw.profileFinanceEstimates,{profile,...bounds,latestYear,clubIds:ids,requireClosures:true,players:raw.players});
  if (problem) return problem;
  const book = raw.profileFinanceEstimates as unknown as ProfileFinanceEstimateBook;
  if(raw.profileCash!==undefined) {
    const cashProblem=profileCashRuntimeProblem(raw.profileCash);
    if(cashProblem) return cashProblem;
    const releaseProblem = profileMlbReleaseBookProblem(raw as unknown as LeagueState);
    if (releaseProblem) return releaseProblem;
    const taxProblem = profileAnnualCbtProblem(raw as unknown as LeagueState);
    if (taxProblem) return taxProblem;
    const actual=raw.profileCash as unknown as import('./profile-cash-runtime').ProfileCashRuntime;
    if (raw.profileMlbDraftLedger !== undefined) {
      const draftProblem = profileDraftCashProblem(raw.profileMlbDraftLedger as MlbDraftLedger, actual.cash);
      if (draftProblem) return draftProblem;
    } else if (Object.values(actual.cash.operations).some(({ request }) =>
      request.category === 'draft-signing-bonus' || request.category === 'draft-overage-fee')) {
      return 'Missing actual MLB draft ledger';
    }
    if (raw.profileMlbInternational !== undefined) {
      const internationalProblem = profileInternationalCashProblem(raw.profileMlbInternational as Record<number, ProfileMlbInternational>, actual.cash);
      if (internationalProblem) return internationalProblem;
    } else if (Object.values(actual.cash.operations).some(({ request }) => request.category === 'international-signing-bonus')) {
      return 'Missing international signing market';
    }
    if(actual.openedOn!==`${bounds.lastFastYear+1}-01-01`) return 'Actual cash origin differs from observed history';
    for(const id of ids) {
      const opening=actual.cash.clubs[id]?.opening,last=book.seasons.find(row=>row.year===bounds.lastFastYear&&row.clubId===id);
      if(!opening||!last||opening.source.kind!=='F-est-carryover'||opening.amountCents!==Math.round(last.closingCash*100_000)||opening.source.estimate.throughYear!==bounds.lastFastYear) return 'Actual cash carryover differs from its saved estimate';
    }
  }
  else if (raw.profileMlbDraftLedger !== undefined || raw.profileMlbInternational !== undefined) return 'Actual MLB recruitment requires its cash book';
  const last = Math.max(bounds.firstYear-1,...book.seasons.map(row=>row.year));
  if (!fast && last !== bounds.lastFastYear) return 'Recorded history has an incomplete F-est predecessor';
  if (fast && last !== (raw.year as number) && last !== (raw.year as number)-1) return 'Fast checkpoint has missing prior closures';
  if (!book.seasons.length) {
    const {profileFinanceEstimates:_book,...empty}=raw;
    if (!isProfileFinancePristineStart(empty,bounds.firstYear,bounds.lastFastYear,ids)) return 'An empty F-est book belongs only to the untouched initial year';
  }
  return null;
}
