import { rng } from '../draftroom';
import { draftPolicy, npbDraftPolicy, requireNpbDraftPolicy, draftMessage } from './profile-draft';
import { salaryIn } from './contracts';
import { noteMove } from './moves';
import draftMessages from '../i18n/profiles/npb-draft.json';
import { requiredRule } from '../rules/access';
import { rulesFor } from '../rules/history';
import { k as __i18n_k } from '../i18n/index';
/* The second draft (2차 드래프트, RULES.md §6): every other winter since 2023. Each club protects 35;
   players in their first three pro years, this winter's free-agent signings and foreign players are
   exempt. Clubs pick in reverse order of the standings for three rounds (the bottom three get two more
   picks), may pass, pay 4억 / 3억 / 2억 / 1억 by round to the club losing the player, and a club loses at
   most four players. */
import { iga, ro } from './josa';
import type { Player, PlayerId, TeamId } from '../model/types';
import { rules } from '../rules/profile';
import { movePlayer } from './market';
import { isForeign, keepValue } from './players';
import { firstTeamIds, orgPlayers, registeredIds, type Decision, type LeagueState } from './state';
import { logTransaction } from './trade';
import { moveNews } from './movenews';
import { SECOND } from './tuning';
import { profileCalendarDate } from './profile-calendar';
import { profileSigningRoom } from './profile-organization';
import { removeFromRoster } from './offseason';

const R = () => requiredRule('secondaryDraft');

export interface SecondDraftState {
  year: number;
  slots: { teamId: TeamId; round: number }[];
  next: number;
  /** Protected lists by club (the user's arrives with its decision). */
  protected: Record<TeamId, PlayerId[]>;
  losses: Record<TeamId, number>;
  /** Clubs that passed: they pick no more. */
  passed: TeamId[];
  /** Players taken in this draft cannot be taken again. */
  picked?: PlayerId[];
  /** A submitted-list exchange shares this draft lifecycle, with a saved ballot/order. */
  active?: {
    clubs: TeamId[];
    submitted: Record<TeamId, PlayerId[]>;
    ballots: Record<TeamId, PlayerId>;
    priority: TeamId[];
    selected: TeamId[];
    prepared: boolean;
    /** Mandatory exchanges are committed together, never as temporary 71-player rosters. */
    pendingTransfers?: { id: PlayerId; from: TeamId; to: TeamId; round: number }[];
  };
}

/** 1.9.4: from the year-by-year rules (rules/history.ts): every other winter from 2023 in the game's years. */
export const isSecondDraftYear = (calendarYear: number) => npbDraftPolicy() ? calendarYear >= requireNpbDraftPolicy().active.firstYear : draftPolicy() ? unsupportedSequentialSecondDraft() : !!rules().secondaryDraft && rulesFor(calendarYear).secondDraft;
function unsupportedSequentialSecondDraft(): never { throw new Error('Sequential Rule 5 progression is not connected here'); }

/** Players who never need protecting. */
const exempt = (p: Player, year: number) =>
  isForeign(p) || p.proSince >= year - (R().exemptProYears - 1) || (p.contract?.kind === 'freeAgent' && p.contract.signedIn === year);

/** Everyone a club could lose: its players and its soldiers, less the exempt. */
export function exposable(s: LeagueState, teamId: TeamId, year: number): Player[] {
  if (!rules().secondaryDraft) return [];
  if (npbDraftPolicy()) return activeDraftCandidates(s, teamId, year);
  if (draftPolicy()) return unsupportedSequentialSecondDraft();
  const soldiers = Object.values(s.players).filter((p) => p.teamId === teamId && p.status === 'military');
  return [...orgPlayers(s, teamId), ...soldiers].filter((p) => !exempt(p, year));
}

const clubsIn = (s: LeagueState, year: number) => firstTeamIds(s, year).filter((id) => id !== s.user?.teamId || s.user.firstTeamYear <= year);

export function openSecondDraft(s: LeagueState, year: number): SecondDraftState {
  if (npbDraftPolicy()) return openActiveDraft(s, year);
  if (draftPolicy()) return unsupportedSequentialSecondDraft();
  if (!rules().secondaryDraft) return { year, slots: [], next: 0, protected: {}, losses: {}, passed: [] };
  const table = s.history.find((h) => h.year === year)?.table ?? [];
  const clubs = clubsIn(s, year);
  const order = [...table].reverse().map((r) => r.teamId).filter((id) => clubs.includes(id));
  const slots: SecondDraftState['slots'] = [];
  for (let round = 1; round <= R().rounds; round++) for (const teamId of order) slots.push({ teamId, round });
  const bottom = order.slice(0, R().extraPicksBottomClubs.clubs);
  for (let k = 0; k < R().extraPicksBottomClubs.picks; k++) for (const teamId of bottom) slots.push({ teamId, round: R().rounds + 1 + k });
  const prot: Record<TeamId, PlayerId[]> = {};
  for (const teamId of clubs) {
    if (teamId === s.user?.teamId) continue;
    prot[teamId] = exposable(s, teamId, year)
      .sort((a, b) => keepValue(b, year + 1) - keepValue(a, year + 1))
      .slice(0, R().protected)
      .map((p) => p.id);
  }
  return { year, slots, next: 0, protected: prot, losses: {}, passed: [] };
}

/** Players `teamId` may take on its turn. */
export function secondPool(s: LeagueState, sd: SecondDraftState, teamId: TeamId): Player[] {
  if (sd.active) return activeDraftPool(s, sd, teamId);
  if (!rules().secondaryDraft) return [];
  return Object.keys(sd.protected)
    .filter((t) => t !== teamId && (sd.losses[t] ?? 0) < R().maxLossPerClub)
    .flatMap((t) => exposable(s, t, sd.year).filter((p) => !sd.protected[t]!.includes(p.id) && !sd.picked?.includes(p.id)))
    .sort((a, b) => keepValue(b, sd.year + 1) - keepValue(a, sd.year + 1));
}

export const feeFor = (round: number) => npbDraftPolicy() ? 0 : draftPolicy() ? unsupportedSequentialSecondDraft() : rules().secondaryDraft ? (R().fees[round - 1] ?? R().laterRoundFee) : 0;

export function makeSecondPick(s: LeagueState, sd: SecondDraftState, id: PlayerId | null) {
  if (!rules().secondaryDraft) return;
  const slot = sd.slots[sd.next]!;
  if (sd.active) {
    const problem = checkSecondPick(s, sd, id);
    if (problem) throw new Error(problem);
  }
  sd.next++;
  if (!id) {
    sd.passed.push(slot.teamId);
    return;
  }
  const p = s.players[id]!;
  const from = p.teamId!;
  sd.losses[from] = (sd.losses[from] ?? 0) + 1;
  (sd.picked ??= []).push(id);
  if (sd.active) {
    if (slot.round === 1) {
      (sd.active.pendingTransfers ??= []).push({ id, from, to: slot.teamId, round: slot.round });
      sd.active.selected.push(slot.teamId);
      // The selected player's source club gets the next turn unless it already selected.
      const following = sd.slots.findIndex((x, i) => i >= sd.next && x.round === 1 && x.teamId === from);
      if (following >= 0) sd.slots.splice(sd.next, 0, sd.slots.splice(following, 1)[0]!);
      if (sd.slots[sd.next]?.round !== 1) commitActiveTransfers(s, sd);
    } else {
      movePlayer(s, p, slot.teamId);
      recordActiveTransfer(s, id, from, slot.teamId, slot.round);
    }
    return;
  }
  if (p.status === 'military') {
    p.teamId = slot.teamId;
    if (p.contract) p.contract.teamId = slot.teamId;
  } else movePlayer(s, p, slot.teamId);
  const fee = feeFor(slot.round);
  const u = s.user;
  const short = (t: TeamId) => s.teams.find((x) => x.id === t)?.short ?? t;
  if (u && slot.teamId === u.teamId) {
    u.fund -= fee;
    u.ledger.push({ year: sd.year, label: __i18n_k("league.seconddraft.makeSecondPick.label.891daa9c", { round: slot.round, name: p.name }), amount: -fee });
    (u.log ??= []).push({ year: sd.year, text: __i18n_k("league.seconddraft.makeSecondPick.text.ad3a3b59", { round: slot.round, name: p.name, short: short(from) }) });
  }
  if (u && from === u.teamId) {
    u.fund += fee;
    u.ledger.push({ year: sd.year, label: __i18n_k("league.seconddraft.makeSecondPick.label.545b0033", { name: p.name }), amount: fee });
    (u.log ??= []).push({ year: sd.year, text: __i18n_k("league.seconddraft.makeSecondPick.text.019f27ea", { name: iga(p.name), short: ro(short(slot.teamId)) }) });
  }
  logTransaction(s, __i18n_k("league.seconddraft.makeSecondPick.bf720a3a", { round: slot.round, short: short(slot.teamId), name: p.name, short2: short(from) }), [p.id]);
  moveNews(s, { type: 'secondDraft', teamId: slot.teamId, from, id, round: slot.round }, `${sd.year}-11-20`);
}

function recordActiveTransfer(s: LeagueState, id: PlayerId, from: TeamId, to: TeamId, round: number): void {
  const p = s.players[id]!;
  noteMove(s, p, 'secondDraft', from, to, `${round}R`, profileCalendarDate(s));
  const names = { team: s.teams.find((t) => t.id === from)?.short ?? from, target: s.teams.find((t) => t.id === to)?.short ?? to, name: p.name };
  logTransaction(s, draftMessages.activeMove.ko.replace(/\{(team|target|name)\}/g, (_, key: keyof typeof names) => names[key]), [id]);
}

function commitActiveTransfers(s: LeagueState, sd: SecondDraftState): void {
  const moves = sd.active!.pendingTransfers ?? [];
  for (const teamId of sd.active!.clubs) {
    const after = registeredIds(s, teamId).length + moves.filter((x) => x.to === teamId).length - moves.filter((x) => x.from === teamId).length;
    if (after > rulesFor(sd.year + 1).rosterLimit) throw new Error('Active-draft exchange exceeds the registered roster limit');
  }
  for (const move of moves) removeFromRoster(s, s.players[move.id]!);
  for (const move of moves) { movePlayer(s, s.players[move.id]!, move.to); recordActiveTransfer(s, move.id, move.from, move.to, move.round); }
  delete sd.active!.pendingTransfers;
}

/** Runs AI picks until the user is on the clock or the draft is over. */
export function runSecondDraft(s: LeagueState, sd: SecondDraftState): 'wait' | 'done' {
  if (!rules().secondaryDraft) return 'done';
  if (sd.active && !prepareActiveDraft(s, sd)) return 'wait';
  while (sd.next < sd.slots.length) {
    const slot = sd.slots[sd.next]!;
    if (sd.passed.includes(slot.teamId)) {
      sd.next++;
      continue;
    }
    if (slot.teamId === s.user?.teamId) {
      s.pending = secondPickDecision(s, sd);
      return 'wait';
    }
    const best = secondPool(s, sd, slot.teamId)[0];
    makeSecondPick(s, sd, best && (sd.active && slot.round === 1 || keepValue(best, sd.year + 1) >= SECOND.minValue) ? best.id : null);
  }
  return 'done';
}

export function secondProtectDecision(s: LeagueState, sd: SecondDraftState): Decision {
  const candidates = exposable(s, s.user!.teamId, sd.year)
    .sort((a, b) => keepValue(b, sd.year + 1) - keepValue(a, sd.year + 1))
    .map((p) => p.id);
  return { kind: 'secondProtect', candidates, protect: R().protected };
}

export function secondPickDecision(s: LeagueState, sd: SecondDraftState): Decision {
  const slot = sd.slots[sd.next]!;
  return { kind: 'secondPick', round: slot.round, fee: feeFor(slot.round), candidates: secondPool(s, sd, slot.teamId).slice(0, 80).map((p) => p.id), ...(sd.active && slot.round === 1 ? { mustPick: true } : {}) };
}

/** The latest official exemptions/order were not publicly verified. These predicates and the
 * submitted-list exchange model are explicit assumptions, documented in NPB-DRAFT-MODEL.md. */
export function activeDraftCandidates(s: LeagueState, teamId: TeamId, year: number): Player[] {
  const policy = requireNpbDraftPolicy().active;
  const fa = rules().freeAgency;
  return orgPlayers(s, teamId).filter((p) => {
    const c = p.contract;
    if (!c || p.status !== 'active' || p.proSince > year || isForeign(p) || c.kind === 'development' || c.kind === 'freeAgent') return false;
    if (c.salaries.filter((row) => row.season > c.signedIn).length > 1 || p.moves?.some((row) => row.kind === 'fa' || row.kind === 'secondDraft' && Number(row.date.slice(0, 4)) === year - 1)) return false;
    const threshold = p.origin.entryCategory === 'college' ? fa.seasonsCollege : fa.seasonsHighSchool;
    if (p.service.creditedSeasons >= threshold || p.service.lastFreeAgencyAt !== undefined) return false;
    return salaryIn(p, year + 1) < policy.exceptionSalaryMaximum;
  }).sort((a, b) => keepValue(b, year + 1) - keepValue(a, year + 1) || a.id.localeCompare(b.id));
}

export function checkSecondSubmission(s: LeagueState, sd: SecondDraftState, teamId: TeamId, ids: PlayerId[]): string | null {
  const active = sd.active, policy = requireNpbDraftPolicy().active;
  if (!active || !active.clubs.includes(teamId) || active.submitted[teamId]) return draftMessage('alreadySubmitted');
  const candidates = activeDraftCandidates(s, teamId, sd.year);
  if (ids.some((id) => !candidates.some((p) => p.id === id))) return draftMessage('invalidSubmission');
  const high = ids.filter((id) => salaryIn(s.players[id]!, sd.year + 1) >= policy.regularSalaryMaximum);
  const minimum = policy.minimumCandidates + (high.length ? 1 : 0);
  if (new Set(ids).size !== ids.length || ids.length < minimum || ids.length > policy.maximumCandidates || high.length > 1 || ids.some((id) => !candidates.some((p) => p.id === id))) return draftMessage('invalidSubmission');
  return null;
}

export function submitSecondCandidates(s: LeagueState, sd: SecondDraftState, teamId: TeamId, ids: PlayerId[]): void {
  const problem = checkSecondSubmission(s, sd, teamId, ids);
  if (problem) throw new Error(problem);
  sd.active!.submitted[teamId] = [...ids];
}

export function secondSubmissionDecision(s: LeagueState, sd: SecondDraftState): Decision {
  const policy = requireNpbDraftPolicy().active;
  return { kind: 'secondSubmit', candidates: activeDraftCandidates(s, s.user!.teamId, sd.year).map((p) => p.id), minimum: policy.minimumCandidates, maximum: policy.maximumCandidates };
}

/** Same legal low-public-value list for CPU clubs and the user's explicit auto action. */
export function recommendedSecondSubmission(s: LeagueState, sd: SecondDraftState, teamId: TeamId): PlayerId[] {
  const policy = requireNpbDraftPolicy().active;
  return activeDraftCandidates(s, teamId, sd.year).reverse()
    .filter((p) => salaryIn(p, sd.year + 1) < policy.regularSalaryMaximum)
    .slice(0, policy.minimumCandidates).map((p) => p.id);
}

function openActiveDraft(s: LeagueState, year: number): SecondDraftState {
  const clubs = clubsIn(s, year);
  const sd: SecondDraftState = { year, slots: [], next: 0, protected: {}, losses: {}, passed: [], active: { clubs, submitted: {}, ballots: {}, priority: [], selected: [], prepared: false } };
  for (const teamId of clubs) {
    if (teamId === s.user?.teamId) continue;
    // Never silently expose the entire roster when a club cannot submit a legal list.
    submitSecondCandidates(s, sd, teamId, recommendedSecondSubmission(s, sd, teamId));
  }
  return sd;
}

function prepareActiveDraft(s: LeagueState, sd: SecondDraftState): boolean {
  const active = sd.active!;
  if (active.prepared) return true;
  if (active.clubs.some((teamId) => !active.submitted[teamId])) {
    if (s.user && active.clubs.includes(s.user.teamId)) { s.pending = secondSubmissionDecision(s, sd); return false; }
    throw new Error('Missing active-draft submitted list');
  }
  const votes: Record<TeamId, number> = Object.fromEntries(active.clubs.map((id) => [id, 0]));
  for (const teamId of active.clubs) {
    const pool = Object.entries(active.submitted).filter(([id]) => id !== teamId).flatMap(([, ids]) => ids.map((id) => s.players[id]!));
    pool.sort((a, b) => keepValue(b, sd.year + 1) - keepValue(a, sd.year + 1) || a.id.localeCompare(b.id));
    if (!pool[0]) throw new Error('No active-draft exchange partner');
    active.ballots[teamId] = pool[0].id;
    votes[pool[0].teamId!]!++;
  }
  const r = rng(`${s.seed}|submitted-draft-order|${sd.year}`);
  const tie = Object.fromEntries([...active.clubs].sort().map((id) => [id, r()]));
  active.priority = [...active.clubs].sort((a, b) => votes[b]! - votes[a]! || tie[a]! - tie[b]! || a.localeCompare(b));
  sd.slots = active.priority.map((teamId) => ({ teamId, round: 1 }));
  if (requireNpbDraftPolicy().active.optionalSecondRound) sd.slots.push(...[...active.priority].reverse().map((teamId) => ({ teamId, round: 2 })));
  active.prepared = true;
  return true;
}

/** A bipartite feasibility check prevents the last required club being left only its own player.
 * This is deterministic administration, not an extra random choice or fabricated match result. */
function canCompleteExchange(clubs: TeamId[], owners: TeamId[]): boolean {
  if (clubs.length !== owners.length) return false;
  const assigned = new Map<TeamId, TeamId>();
  const place = (club: TeamId, visited: Set<TeamId>): boolean => {
    for (const owner of owners) {
      if (owner === club || visited.has(owner)) continue;
      visited.add(owner);
      const previous = assigned.get(owner);
      if (!previous || place(previous, visited)) { assigned.set(owner, club); return true; }
    }
    return false;
  };
  return clubs.every((club) => place(club, new Set()));
}

function activeDraftPool(s: LeagueState, sd: SecondDraftState, teamId: TeamId): Player[] {
  const active = sd.active!, round = sd.slots[sd.next]?.round ?? 1;
  if (round > 1 && profileSigningRoom(s, teamId, sd.year) <= 0) return [];
  const remaining = active.clubs.filter((id) => !active.selected.includes(id) && id !== teamId);
  return Object.entries(active.submitted).filter(([owner]) => owner !== teamId && (sd.losses[owner] ?? 0) < round).flatMap(([owner, ids]) => {
    if (round === 1 && !canCompleteExchange(remaining, active.clubs.filter((id) => !sd.losses[id] && id !== owner))) return [];
    return ids.map((id) => s.players[id]!).filter((p) => p && p.teamId === owner && !sd.picked?.includes(p.id));
  }).sort((a, b) => keepValue(b, sd.year + 1) - keepValue(a, sd.year + 1) || a.id.localeCompare(b.id));
}

export function checkSecondPick(s: LeagueState, sd: SecondDraftState, id: PlayerId | null): string | null {
  const slot = sd.slots[sd.next];
  if (!slot || id && !secondPool(s, sd, slot.teamId).some((p) => p.id === id)) return draftMessage('invalidPick');
  if (sd.active && slot.round === 1 && !id) return draftMessage('mustPick');
  return null;
}
