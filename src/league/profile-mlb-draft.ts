import { votedMlbDraftPolicy, newProfileBoardPicks } from './profile-board-draft';
import { mlbPlanPolicy, type MlbBoardDraftPick } from '../rules/profiles/mlb-draft-policy';
import { assembleMlbDraftEntitlements } from '../rules/profiles/mlb-draft-entitlements';
import type { Player, PlayerId, TeamId } from '../model/types';
import { leagueProfile } from '../rules/profile';
import { mlbDraftOrder, MLB_DRAFT, type MlbDraftLottery, type MlbDraftOrderRequest, type MlbDraftPick } from '../rules/profiles/mlb-draft';
import { rng } from '../draftroom';
import { mlbDraftRoundDate, mlbYearDates } from '../rules/profiles/mlb-calendar';
import { entryQualificationsMet } from '../leagues/us/entry-eligibility';
import { assessUSAcademicDraft, enrollUSUnsignedProspect, type USAcademicRecord } from '../leagues/us/academic-records';
import { profileAcademicEligible } from './profile-mlb-academic';
import { draftClass } from './players';
import type { Decision, DraftSlot, DraftState, LeagueState } from './state';
import { profileCalendarDate } from './profile-calendar';
import { emptyMlbDraftLedger, passMlbLedgerPick, registerMlbLedgerPlan } from './profile-mlb-draft-ledger';

export interface MlbSequentialDraftState {
  version: 1;
  phase: 'regular' | 'done';
  lottery: MlbDraftLottery;
  /** Overall selections skipped, not a declaration that the club withdrew from all later rounds. */
  passed: number[];
  supply: { batches: number; newTarget: number; newEligible: number; returning: number; generated: number };
  completedOn?: string;
}
export interface MlbAmateurRecords {
  version: 1;
  prospects: Record<PlayerId, {
    createdYear: number;
    academic?: USAcademicRecord;
    priorSelectingClubs: TeamId[];
    consentedClubs: TeamId[];
  }>;
}
export interface MlbSavedDraftPlan {
  boardPicks?: MlbBoardDraftPick[];
  version: 1;
  year: number;
  sourceSeason: number;
  basis: 'recorded-standings-and-postseason';
  request: MlbDraftOrderRequest;
  lottery: MlbDraftLottery;
  picks: MlbDraftPick[];
  tiedDraws: Record<TeamId, number>;
}

/** Previous records break equal draft percentages; a saved seeded final draw resolves exhausted history. */
export function prepareMlbDraftPlan(s: LeagueState, year: number): MlbSavedDraftPlan {
  requireSequential();
  const saved = s.profileMlbDraftPlans?.[year];
  if (saved) {
    if (saved.version !== 1 || saved.year !== year || saved.lottery.winners.length !== mlbPlanPolicy(saved.request.policy).lotteryPicks || saved.picks.length !== saved.request.baseOrder.length * mlbPlanPolicy(saved.request.policy).rounds) throw new Error('Invalid saved MLB draft plan');
    return saved;
  }
  const summary = s.history.find((row) => row.year === year - 1);
  if (!summary || ![30, 32, 34].includes(summary.table.length) || summary.table.some((row) => row.w + row.l <= 0)) throw new Error('MLB draft needs the previous completed season, not current July standings');
  const participants = s.teams.filter((team) => s.rosters[team.id] && (team.founded === undefined || team.founded <= year)).map((team) => team.id);
  if (![30, 32, 34].includes(participants.length)) throw new Error('MLB draft requires thirty or thirty-two participating organizations');
  const unknown = participants.filter((id) => !summary.table.some((row) => row.teamId === id));
  const expansion = s.user && s.twelve && s.user.firstTeamYear >= year ? [s.user.teamId, s.twelve.teamId,...(s.profileAssignments?.expansion?.established??[]).map(t=>t.teamId).filter(id=>unknown.includes(id))] : [];
  if (unknown.length && (unknown.length !== expansion.length || unknown.some((id) => !expansion.includes(id)))) throw new Error('A draft participant has no previous-season record or approved expansion priority');
  const priority = unknown.length ? expansion : undefined;
  const draw = rng(`${s.seed}|mlb-profile-draft-ties|${year}`);
  const tiedDraws = Object.fromEntries([...participants].sort().map((id) => [id, draw()]));
  const histories = [...s.history].filter((row) => row.year < year).sort((a, b) => b.year - a.year);
  const percentageOrder = (a: string, b: string): number => {
    for (const history of histories) {
      const left = history.table.find((row) => row.teamId === a), right = history.table.find((row) => row.teamId === b);
      if (!left || !right || left.w + left.l <= 0 || right.w + right.l <= 0) break;
      const diff = left.w * (right.w + right.l) - right.w * (left.w + left.l);
      if (diff) return diff;
    }
    return tiedDraws[a]! - tiedDraws[b]! || a.localeCompare(b);
  };
  const playoff = new Set(summary.series.flatMap((series) => [series.high, series.low]));
  if (playoff.size !== 12 || !summary.champion || !playoff.has(summary.champion)) throw new Error('MLB draft order requires completed twelve-club postseason evidence');
  const stages = { wildcard: 0, semipo: 1, po: 2, ks: 3 };
  const elimination = (id: string) => id === summary.champion ? 4 : Math.max(...summary.series.filter((series) => [series.high, series.low].includes(id) && series.winner !== id).map((series) => stages[series.round]));
  const nonPlayoffOrder = summary.table.map((row) => row.teamId).filter((id) => !playoff.has(id)).sort(percentageOrder);
  const playoffOrder = [...playoff].sort((a, b) => elimination(a) - elimination(b) || percentageOrder(a, b));
  // The earlier approved preparation priority remains in rounds 2–20; CONTINUE replaces only R1 with 7/8.
  const baseOrder = [...(priority ?? []), ...nonPlayoffOrder, ...playoffOrder];
  if (baseOrder.length !== participants.length || baseOrder.some((id) => !participants.includes(id))) throw new Error('MLB historical draft participants do not match current organizations');
  const policy = votedMlbDraftPolicy(s, year);
  const request: MlbDraftOrderRequest = { ...(policy ? { policy } : {}), seed: `${s.seed}|mlb-draft|${year}`, baseOrder, nonPlayoffOrder, ...(priority ? { expansionPriority: priority } : {}) };
  const plan: MlbSavedDraftPlan = { version: 1, year, sourceSeason: summary.year, basis: 'recorded-standings-and-postseason', request, ...mlbDraftOrder(request), tiedDraws };
  const boardPicks = newProfileBoardPicks(s, year, participants);
  if (boardPicks.length) plan.boardPicks = boardPicks;
  (s.profileMlbDraftPlans ??= {})[year] = plan;
  return plan;
}

export function mlbProfileDraftSlots(s: LeagueState, year: number): DraftSlot[] {
  const plan = prepareMlbDraftPlan(s, year);
  if (s.profileCash && !s.profileHistory) {
    const ledger = s.profileMlbDraftLedger ?? emptyMlbDraftLedger();
    const registeredOn = mlbYearDates(year).draftOn;
    if (!ledger.years[year] && profileCalendarDate(s) !== registeredOn) throw new Error('The live MLB draft must open on its scheduled date');
    if (!ledger.years[year] && s.teams.some(team => team.id === s.user?.teamId && team.founded < year && !(s.user?.settings.start==='takeover' && year===(s.user.managementSince??s.user.leagueScenario?.since))) && !ledger.years[year - 1]) {
      throw new Error('The prior live MLB draft ledger is missing');
    }
    const next = registerMlbLedgerPlan(ledger, {
      basis: 'live', policyVersion: 'mlb-section-6-v1', registeredOn, year, lottery: plan.lottery,
      baseOrder: plan.request.baseOrder, basePicks: plan.picks,
      ...(plan.request.policy ? { policy: plan.request.policy } : {}), ...(plan.boardPicks ? { boardPicks: plan.boardPicks } : {}), priorYearBasis: ledger.years[year - 1] ? 'live' : 'history-only',
    });
    s.profileMlbDraftLedger = next;
    const registered = next.years[year]!;
    return registered.order.map(id => {
      const pick = registered.picks[id]!;
      return { teamId: pick.teamId, round: pick.round, label: mlbPickLabel(pick), slotValue: pick.slot, scheduledOn: pick.scheduledOn, ledgerPickId: id };
    });
  }
  const picks = plan.boardPicks?.length ? assembleMlbDraftEntitlements({ year, basePicks: plan.picks, baseOrder: plan.request.baseOrder,
    lottery: plan.lottery, policy: plan.request.policy, boardPicks: plan.boardPicks, compensations: [], forfeitures: [] }).picks : plan.picks;
  return picks.map((pick) => ({ teamId: pick.teamId, round: pick.round, label: mlbPickLabel(pick), slotValue: pick.slot,
    scheduledOn: mlbDraftRoundDate(year, pick.round, undefined, plan.request.policy?.rounds) }));
}

function mlbPickLabel(pick: MlbDraftPick & { selectionKind?: string }): string {
  const tag = pick.selectionKind === 'cb-a' ? 'CB-A' : pick.selectionKind === 'cb-b' ? 'CB-B' : pick.selectionKind === 'ppi' ? 'PPI' : '';
  return `${pick.round}R${tag ? ` · ${tag}` : ''}`;
}

/** Opening consumes the already-saved plan. A load or UI rerender cannot draw a new lottery. */
export function openMlbDraftFromSlots(s: LeagueState, year: number, slots: DraftSlot[]): DraftState {
  const plan = prepareMlbDraftPlan(s, year), expected = mlbProfileDraftSlots(s, year);
  if (JSON.stringify(slots) !== JSON.stringify(expected)) throw new Error('MLB draft slots differ from the saved lottery plan');
  return generateMlbDraft(s, year, plan.request, plan, expected);
}

/** The civil calendar creates its slots directly from the saved plan and verified ledger. */
export function openMlbCalendarDraft(s: LeagueState, year: number): DraftState {
  const slots = mlbProfileDraftSlots(s, year);
  const plan = s.profileMlbDraftPlans![year]!;
  return generateMlbDraft(s, year, plan.request, plan, slots);
}

function requireSequential(): void {
  if (leagueProfile().draftPolicy?.firstRound !== 'weighted-order-lottery') throw new Error('Sequential draft requires its own profile policy');
}

const unsignedAcademics = new WeakMap<MlbAmateurRecords['prospects'], PlayerId[]>();
/** N-new/Q-rem: a saved unsigned player is reassessed, never recreated or silently turned professional. */
export function updateMlbUnsignedAcademics(s: LeagueState, date: string): void {
  if (leagueProfile().draftPolicy?.firstRound !== 'weighted-order-lottery') return;
  const records = s.profileAmateurs?.prospects;
  if (!records) return;
  // New intake/reassessment replaces the record dictionary. Within that cohort,
  // signing cannot turn a professional back into an amateur; enrolment only closes
  // a pending decision. Do not rescan all prior signed classes every civil day.
  let pending = unsignedAcademics.get(records);
  if (!pending) {
    pending = Object.keys(records).filter(id => {
      const row = records[id]!, p = s.players[id];
      return p && !p.teamId && !p.contract && p.status === 'amateur' && row.academic &&
        !row.academic.enrollment && row.academic.intendsCollege && row.academic.initialYearsRemaining;
    });
    unsignedAcademics.set(records, pending);
  }
  let closed = false;
  for (const id of pending) {
    const row = records[id]!;
    const p = s.players[id];
    if (!p || p.teamId || p.contract || p.status !== 'amateur' || !row.academic || row.academic.enrollment ||
        !row.academic.intendsCollege || !row.academic.initialYearsRemaining || date < `${row.createdYear}-09-01`) continue;
    row.academic = enrollUSUnsignedProspect(row.academic, date, true);
    closed ||= !!row.academic.enrollment;
  }
  if (closed) unsignedAcademics.set(records, pending.filter(id => !records[id]!.academic?.enrollment));
}

function academicRecord(p: Player, year: number): USAcademicRecord | undefined {
  const eligibility = p.origin.entryEligibility;
  if (!eligibility || eligibility.residency !== 'draftRegion' || !entryQualificationsMet(eligibility, p.birthday)) return undefined;
  return { version: 1, basis: 'fictional-Q-rem', playerId: p.id, createdYear: year,
    initialYearsRemaining: p.origin.entryCategory === 'college-graduate' ? 0 : p.origin.entryCategory === 'college-early' ? 1 : eligibility.academic === 'juniorCollegeOneYear' ? 2 : 4,
    initialQualification: eligibility.academic, intendsCollege: p.origin.sourceAmateurIntent === 'college', enrollment: null };
}

/** Generate with the original abilities, then use recorded R95/Q1 residence/education on the actual July date.
 * Extra generated prospects remain recorded; they are not fake contracts or minor-team members. */
export function openMlbDraft(s: LeagueState, year: number, request: MlbDraftOrderRequest): DraftState {
  return generateMlbDraft(s, year, request, mlbDraftOrder(request));
}
function generateMlbDraft(
  s: LeagueState, year: number, request: MlbDraftOrderRequest, plan: { lottery: MlbDraftLottery; picks: MlbDraftPick[] },
  slots = plan.picks.map((pick): DraftSlot => ({ teamId: pick.teamId, round: pick.round, label: `${pick.round}R`, slotValue: pick.slot, scheduledOn: mlbDraftRoundDate(year, pick.round, undefined, request.policy?.rounds) })),
): DraftState {
  requireSequential();
  const dates = mlbYearDates(year);
  if (s.profileCalendar?.draft?.year === year) throw new Error('The MLB calendar draft is already open');
  if (request.baseOrder.some((id) => !s.rosters[id])) throw new Error('Draft participant has no organization');
  const records: MlbAmateurRecords = { version: 1, prospects: { ...s.profileAmateurs?.prospects } };
  const generated: Player[] = [], eligible: PlayerId[] = [], returning: PlayerId[] = [];
  // Prepare every mutation locally. Failed generation cannot leave a partially open pool or new rights.
  for (const [id, row] of Object.entries(records.prospects)) {
    const p = s.players[id];
    if (!p || p.teamId || p.contract || p.status !== 'amateur' || !row.academic || row.createdYear >= year || !p.origin.entryEligibility) continue;
    const prior = s.profileDraftRights?.[id];
    if (prior?.state === 'held' && prior.expiresOn >= dates.draftOn) continue;
    const academic = enrollUSUnsignedProspect(row.academic, dates.draftOn, true);
    records.prospects[id] = { ...row, academic };
    if (assessUSAcademicDraft(academic, p.origin.entryEligibility, p.birthday, dates.draftOn).eligible) returning.push(id);
  }
  const target = Math.ceil(slots.length * 1.5);
  let batches = 0;
  while (eligible.length < target) {
    if (batches >= 1000) throw new Error('Original prospect generator could not fill the MLB draft');
    const batch = batches++, pool = draftClass(`${s.seed}|mlb-domestic-supply|${year}|${batch}`, year);
    // draftClass owns these freshly generated players; none have been installed in the state yet.
    for (const p of pool) {
      p.id = `mlb-amateur:${year}:${batch}:${p.id}`;
      if (s.players[p.id] || records.prospects[p.id]) throw new Error('Duplicate MLB prospect generation');
      p.teamId = null; p.contract = null; p.status = 'amateur';
      if (!p.origin.entryEligibility) throw new Error('MLB prospect requires recorded residence and education');
      p.origin.entryEligibility = { ...p.origin.entryEligibility, assessedOn: dates.draftOn };
      const academic = academicRecord(p, year);
      records.prospects[p.id] = { createdYear: year, ...(academic ? { academic } : {}), priorSelectingClubs: [], consentedClubs: [] };
      if (academic) eligible.push(p.id);
      generated.push(p);
    }
  }
  const result: DraftState = { year, slots, next: 0, pool: [...eligible, ...returning], developmentDone: true, userDevelopmentDone: true,
    sequential: { version: 1, phase: 'regular', lottery: plan.lottery, passed: [], supply: { batches, newTarget: target, newEligible: eligible.length, returning: returning.length, generated: generated.length } } };
  for (const p of generated) s.players[p.id] = p;
  s.profileAmateurs = records;
  return result;
}

/** No reselection by the prior club without an actual recorded consent. No nationality shortcut. */
export function mlbDraftEligible(s: LeagueState, d: DraftState, teamId = d.slots[d.next]?.teamId): PlayerId[] {
  if (!d.sequential || !teamId) return [];
  const date = d.slots[d.next]?.scheduledOn;
  if (!date) throw new Error('Sequential pick needs an actual draft date');
  return d.pool.filter(id => mlbProspectEligible(s, id, teamId, date));
}

function mlbProspectEligible(s: LeagueState, id: PlayerId, teamId: string, date: string, academicToday?: Map<PlayerId, boolean>): boolean {
  const p = s.players[id], row = s.profileAmateurs?.prospects[id];
  if (!p || p.status !== 'amateur' || p.teamId || p.contract || !row?.academic || !p.origin.entryEligibility) return false;
  if (row.priorSelectingClubs.includes(teamId) && !row.consentedClubs.includes(teamId)) return false;
  const cached = academicToday?.get(id);
  if (cached !== undefined) return cached;
  const eligible = profileAcademicEligible(row.academic, p.origin.entryEligibility, p.birthday, date);
  academicToday?.set(id, eligible);
  return eligible;
}

export function mlbDraftBonus(slot: DraftSlot): number {
  if (slot.round === undefined || slot.slotValue === undefined || !Number.isFinite(slot.slotValue) || slot.slotValue < 0) throw new Error('Missing native MLB draft slot');
  return slot.round > MLB_DRAFT.slots.rounds ? MLB_DRAFT.slots.lateRoundRequest : slot.slotValue;
}

export function validateMlbPick(s: LeagueState, d: DraftState, p: Player): void {
  const slot = d.slots[d.next];
  if (!d.sequential || d.sequential.phase !== 'regular' || !slot?.scheduledOn || !d.pool.includes(p.id) ||
      !mlbProspectEligible(s, p.id, slot.teamId, slot.scheduledOn)) throw new Error('Invalid MLB draft choice');
  if (profileCalendarDate(s) !== slot.scheduledOn) throw new Error('MLB pick cannot be recorded on a different civil date');
}

export function passMlbPick(s: LeagueState, d: DraftState): void {
  requireSequential();
  if (!d.sequential || d.sequential.phase !== 'regular' || !d.slots[d.next] || profileCalendarDate(s) !== d.slots[d.next]!.scheduledOn) throw new Error('Invalid MLB passed selection');
  const pickId = d.slots[d.next]!.ledgerPickId;
  if (pickId && s.profileMlbDraftLedger) s.profileMlbDraftLedger = passMlbLedgerPick(s.profileMlbDraftLedger, pickId, profileCalendarDate(s));
  else if (s.profileCash && !s.profileHistory) throw new Error('The live passed selection has no ledger entry');
  d.sequential.passed.push(d.next + 1); d.next++;
}

export interface MlbDraftHandlers {
  choose: (teamId: TeamId, eligible: PlayerId[], key: string) => Player | null;
  commit: (player: Player) => void;
  bonuses: () => Decision | null;
}

/** A data-only decision builder avoids importing the UI/expansion registration module into the day clock. */
export function mlbRookieBonusDecision(s: LeagueState, d: DraftState): Decision | null {
  if (!s.user) return null;
  const picks = Object.values(s.profileDraftRights ?? {}).filter((right) => right.system === 'mlb' && right.teamId === s.user!.teamId && right.draftYear === d.year && right.state === 'held' && right.agreedBonus === undefined)
    .sort((a, b) => a.overall - b.overall).map((right) => ({ id: right.id, slot: right.bonus, ask: right.bonus }));
  return picks.length ? { kind: 'rookieBonus', picks, final: false } : null;
}

/** Shared game loop calls again on July 12. 'later' does not skip the remaining selections or advance time. */
export function runMlbDraft(s: LeagueState, d: DraftState, handlers: MlbDraftHandlers): 'wait' | 'later' | 'done' {
  requireSequential();
  if (!d.sequential) throw new Error('Missing sequential draft state');
  const date = profileCalendarDate(s);
  const academicToday = new Map<PlayerId, boolean>();
  while (d.next < d.slots.length) {
    const slot = d.slots[d.next]!;
    if (!slot.scheduledOn) throw new Error('Missing sequential pick date');
    if (slot.scheduledOn > date) return 'later';
    if (slot.scheduledOn < date) throw new Error('Unprocessed MLB draft selection was overtaken by the calendar');
    const eligible = d.pool.filter(id => mlbProspectEligible(s, id, slot.teamId, date, academicToday));
    if (slot.teamId === s.user?.teamId) {
      s.pending = { kind: 'draftPick', overall: d.next + 1, label: slot.label, eligible, canPass: true };
      return 'wait';
    }
    const player = handlers.choose(slot.teamId, eligible, `mlb-sequential|${slot.round}|${slot.teamId}`);
    if (player) { validateMlbPick(s, d, player); handlers.commit(player); }
    else passMlbPick(s, d);
  }
  if (s.user && !d.bonusDone) {
    d.bonusDone = true;
    const decision = handlers.bonuses();
    if (decision) { s.pending = decision; return 'wait'; }
  }
  d.sequential.phase = 'done'; d.sequential.completedOn ??= date;
  // Unselected amateurs are retained for Q-rem/N-new, not deleted by the Korean post-draft cleanup.
  return 'done';
}
